// The CRM's checks, the client's page: its address, Back, refresh, the forms, delete, set aside, merge, the roles.
// Run by qa/test.js: node qa/test.js client
const { mock, setColumnFilter, BUILT, PAGE_URL, check, setup, settled, drawerIdle, cardTab, norm, measure, CF, yes, no,
  cfInfo, kitQ } = require("./lib");

// log and the merge's note.
async function pageSuite(browser) {
  const P = "page: ";
  const unloadPrevented = (page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  const confirms = (page) => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
  const asked = (page) => page.waitForSelector(CF, { timeout: 1500 }).then(() => cfInfo(page)).catch(() => null);
  const shape = (page) => page.evaluate(() => {
    const d = document.querySelector("#drawer"), back = document.querySelector("#card-back"), tabs = [...document.querySelectorAll("#drawer .card-tab")];
    const r = d.getBoundingClientRect(), b = back ? back.getBoundingClientRect() : { width: 0, height: 0 };
    const t = document.querySelector("#drawer-title"), cs = t ? getComputedStyle(t) : null;
    return { open: d.classList.contains("open"), left: Math.round(r.left), width: Math.round(r.width), vw: innerWidth,
      listShown: !!document.querySelector("#list-host") && document.querySelector("#list-host").getClientRects().length > 0,
      back: [Math.round(b.width), Math.round(b.height)], tabs: tabs.map((n) => n.textContent.replace(/\d+/g, "").trim()),
      tabH: Math.min(...tabs.map((n) => n.getBoundingClientRect().height)), serif: cs ? /Palatino/.test(cs.fontFamily) && Number(cs.fontWeight) < 600 : false,
      radius: back ? getComputedStyle(back).borderRadius : "", shadow: back ? getComputedStyle(back).boxShadow : "", hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
  });

  // ---- full width at 1280, 1024 (iPad, touch) and 390 (phone, Russian); a direct link (the other tools' form) opens it
  for (const [w, h, touch, ru] of [[1280, 800, false, false], [1024, 768, true, false], [390, 844, true, true]]) {
    const { ctx, page, errors } = await setup(browser, { width: w, height: h }, touch ? { touch: true } : {});
    await settled(page);
    if (ru) await page.evaluate(() => setLang("ru"));
    await page.goto(PAGE_URL + "?season=off#DLD-0003");          // as ../crm/#DLD-0003 from the Registry, Inventory, Catalogue or Tasks
    await drawerIdle(page);
    const sh = await shape(page);
    const tabsWant = ru ? ["Обзор", "Покупки", w < 721 ? "Резерв" : "Резервы", "Данные клиента", "История"] : ["Overview", "Purchases", w < 721 ? "Reserved" : "Reservations", "Details", "History"];
    check(P + w + "px: a link to #DLD-0003 opens the client's page", sh.open && (await page.evaluate(() => S.cardId)) === "DLD-0003" && /#DLD-0003$/.test(page.url()), JSON.stringify(sh));
    check(P + w + "px: the page takes the full width, the list is hidden", sh.left === 0 && sh.width === sh.vw && !sh.listShown && !sh.hscroll, JSON.stringify(sh));
    check(P + w + "px: Back and the tabs are at least 44 px; the five tabs are there", sh.back[0] >= 44 && sh.back[1] >= 44 && sh.tabH >= 44
      && JSON.stringify(sh.tabs) === JSON.stringify(tabsWant), JSON.stringify(sh));
    check(P + w + "px: square, no shadow, serif title not bold", sh.radius === "0px" && sh.shadow === "none" && sh.serif, JSON.stringify(sh));
    if (touch) {
      const m = await measure(page, "#drawer");
      check(P + w + "px: every control on the page is at least 44 px", m.small.length === 0, m.small.join(", "));
      // the status chips under the name are labels, not buttons: they keep their own small height on touch
      const chipH = await page.$$eval("#drawer .drawer-head .chip", (ns) => ns.map((n) => Math.round(n.getBoundingClientRect().height)));
      check(P + w + "px: the status chips under the name are labels, not 44 px buttons", chipH.length > 0 && chipH.every((h) => h < 36), chipH.join());
    }
    // all five tabs are seen whole, with nothing cut off at the right edge (Russian on a phone included)
    const fit = await page.evaluate(() => { const row = document.querySelector("#drawer .card-tabs");
      return { sw: row.scrollWidth, cw: row.clientWidth, out: [...row.querySelectorAll(".card-tab")].filter((t) => { const r = t.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 0.5; }).map((t) => t.textContent) }; });
    check(P + w + "px: the five tabs fit the width, none cut off", fit.sw <= fit.cw + 1 && fit.out.length === 0, JSON.stringify(fit));
    check(P + w + "px: the kit's bar stays above the page", await page.isVisible("header.kit-head .kit-burger"));
    // scrolled down, the bar stays at the top and the tabs pin right under it
    // (the Overview is short since the redesign: the page is made tall enough to scroll, for this check alone)
    await page.evaluate(() => { document.querySelector("#drawer .drawer-body").style.minHeight = "2000px"; window.scrollTo(0, 900); }); await page.waitForTimeout(100);
    const pin = await page.evaluate(() => ({ y: Math.round(scrollY), bar: Math.round(document.querySelector("header.kit-head").getBoundingClientRect().top),
      barB: Math.round(document.querySelector(".kit-top").getBoundingClientRect().bottom), tabs: Math.round(document.querySelector("#drawer .card-tabs").getBoundingClientRect().top) }));
    // the kit's rule since 24 Dec 2026 (slice 6.5b): to 599 px the bar scrolls away and the tabs stand at the top edge
    check(P + w + "px: scrolled, " + (w < 600 ? "the bar goes and the tabs pin at the top edge" : "the bar stays at the top and the tabs pin under it"),
      pin.y > 0 && (w < 600 ? pin.barB <= 0 && pin.tabs === 0 : pin.bar === 0 && Math.abs(pin.tabs - pin.barB) <= 1), JSON.stringify(pin));
    await page.evaluate(() => window.scrollTo(0, 0));
    // Back from a page opened by a link: to the list
    await page.click("#card-back");
    await page.waitForFunction(() => !S.cardId);
    await settled(page);
    check(P + w + "px: Back from a linked page goes to the list", !/#/.test(page.url()) && (await page.isVisible("#list-host")) && (await page.evaluate(() => S.ov.length)) === 0, page.url());
    check(P + w + "px: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  const { ctx, page, calls, errors } = await setup(browser, { width: 1280, height: 600 });
  await settled(page);
  // ---- from the list: filters and scroll come back, by the page's Back and by the browser's
  await setColumnFilter(page, "abc", ["A", "B"]);
  await settled(page);
  const before = await page.evaluate(() => ({ f: JSON.stringify(S.f), url: location.href, rows: document.querySelectorAll("#list-host tbody tr").length }));
  const rowSel = "#list-host tbody tr:nth-last-child(2)";
  await page.$eval(rowSel, (r) => r.scrollIntoView({ block: "center" }));
  const y0 = await page.evaluate(() => Math.round(scrollY));
  const rowId = await page.getAttribute(rowSel, "data-id");
  await page.click(rowSel); await drawerIdle(page);
  check(P + "a row opens the page at the client's address, at its top", page.url().endsWith("#" + rowId) && (await page.evaluate(() => scrollY)) === 0 && y0 > 0, String(y0));
  await page.click("#card-back");
  await page.waitForFunction(() => !S.cardId); await page.waitForTimeout(100);
  const after = await page.evaluate(() => ({ f: JSON.stringify(S.f), url: location.href, rows: document.querySelectorAll("#list-host tbody tr").length, y: Math.round(scrollY),
    focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null }));
  check(P + "Back returns to the list with its filters", after.f === before.f && after.url === before.url && after.rows === before.rows, JSON.stringify({ before, after }));
  check(P + "Back returns to the list at its scroll, on the row it opened", Math.abs(after.y - y0) <= 2 && after.focus === rowId, JSON.stringify({ y0, after }));
  await page.click(rowSel); await drawerIdle(page);
  await page.goBack();
  await page.waitForFunction(() => !S.cardId); await page.waitForTimeout(100);
  check(P + "the browser's Back does the same", (await page.evaluate(() => Math.round(scrollY))) === after.y && (await page.evaluate(() => JSON.stringify(S.f))) === before.f && page.url() === before.url);
  // ---- refresh: the same client
  await page.click(rowSel); await drawerIdle(page);
  await page.reload();
  await page.waitForFunction(() => typeof S !== "undefined" && !S.locked);
  await drawerIdle(page);
  check(P + "a refresh opens the same client", (await page.evaluate(() => S.cardId)) === rowId && page.url().endsWith("#" + rowId));
  await page.click("#card-back"); await page.waitForFunction(() => !S.cardId); await settled(page);
  check(P + "Back after a refresh goes to the list", !/#/.test(page.url()) && (await page.isVisible("#list-host")));
  // ---- a prospect's address, #PRS-…
  const prs = await page.evaluate(async () => (await call("client_add", { name: "Zz Page Prospect", owner: "Shared (store)", force: true })).client.client_id);
  await page.evaluate((id) => { location.hash = "#" + id; }, prs);
  await drawerIdle(page);
  check(P + "an address #PRS-… opens that prospect's page", /^PRS-\d{3,4}$/.test(prs) && (await page.evaluate(() => S.cardId)) === prs && (await page.textContent("#drawer-title")).includes("Zz Page Prospect"), prs);
  await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.ov.length);

  // ---- unsaved: a note
  await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
  await page.click("#drawer .add-note"); await page.waitForSelector("#note-text");
  check(P + "an empty note is not unsaved", (await unloadPrevented(page)) === false);
  await page.click("#card-back"); await page.waitForTimeout(200);
  check(P + "Back with an empty note goes at once", (await confirms(page)) === 0 && !(await page.evaluate(() => S.cardId)));
  await page.waitForFunction(() => !S.ov.length);
  await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
  await page.click("#drawer .add-note"); await page.waitForSelector("#note-text");
  await page.fill("#note-text", "Zz a note not saved");
  check(P + "a typed note is unsaved", (await unloadPrevented(page)) === true);
  await page.click("#card-back");
  let q = await asked(page);
  check(P + "a typed note: Back asks once, with the kit's question", !!q && kitQ(q), JSON.stringify(q));
  if (q) await no(page);
  check(P + "a typed note: Stay keeps the page and the note", (await page.evaluate(() => S.cardId)) === "DLD-0001" && (await page.inputValue("#note-text")) === "Zz a note not saved");
  await page.goBack().catch(() => {});
  q = await asked(page);
  check(P + "a typed note: the browser's Back asks", !!q && kitQ(q), JSON.stringify(q));
  if (q) await no(page);
  await page.waitForTimeout(100);
  await page.evaluate(() => { location.hash = "#DLD-0002"; });
  q = await asked(page);
  check(P + "a typed note: another client's address asks", !!q && kitQ(q), JSON.stringify(q));
  if (q) await no(page);
  await page.waitForTimeout(100);
  check(P + "a typed note: Stay keeps it after both", (await page.evaluate(() => S.cardId)) === "DLD-0001" && (await page.inputValue("#note-text")) === "Zz a note not saved");
  await page.click("#card-back");
  if (await asked(page)) await yes(page);
  await page.waitForFunction(() => !S.cardId && !S.ov.length); await page.waitForTimeout(100);
  check(P + "a typed note: Leave goes to the list, saves nothing, nothing unsaved", !calls.some((c) => c.action === "add_note") && (await unloadPrevented(page)) === false && !/#/.test(page.url()));

  // ---- unsaved: the contact log (a note, or a choice alone)
  await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
  await page.click("#drawer .log-contact"); await page.waitForSelector("#ct-note");
  check(P + "a contact form as it opened is not unsaved", (await unloadPrevented(page)) === false);
  await page.check('#drawer input[name="ct-ch"][value="call"]');
  check(P + "a contact: how it was made, chosen alone, is unsaved", (await unloadPrevented(page)) === true);
  await page.fill("#ct-note", "Zz will call back");
  await page.click("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu");
  await page.click('#kit-menu [data-kit-key="sec:1"]');
  q = await asked(page);
  check(P + "a contact: a section in the menu asks once", !!q && kitQ(q), JSON.stringify(q));
  if (q) await no(page);
  await page.waitForTimeout(100);
  check(P + "a contact: Stay keeps the page, the view and the note", (await page.evaluate(() => [S.cardId, S.view].join())) === "DLD-0001,clients" && (await page.inputValue("#ct-note")) === "Zz will call back");
  // the views are not on a client's page (its own tabs are): the menu has them
  await page.click("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu");
  await page.click('#kit-menu [data-kit-key="sec:0"]');
  q = await asked(page);
  check(P + "a contact: the list's own section asks once", !!q && kitQ(q), JSON.stringify(q));
  if (q) await yes(page);
  await page.waitForFunction(() => !S.cardId && !S.ov.length); await settled(page);
  check(P + "a contact: Leave on the list's tab goes to the list and logs nothing", !calls.some((c) => c.action === "contact_add") && (await page.isVisible("#list-host")) && (await unloadPrevented(page)) === false);

  // ---- unsaved: the merge's note; a client opened from a client's page, and Back to it
  await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
  await cardTab(page, "cleanup");
  await page.click('#drawer .dups button:has-text("Merge with another record")');
  await page.fill("#lookup-ref", "DLD-0002");
  await page.click("#drawer .dups form.editor button[type=submit]");
  await page.waitForSelector("#merge-reason");
  check(P + "a merge form as it opened is not unsaved", (await unloadPrevented(page)) === false);
  await page.fill("#merge-reason", "Zz same person");
  check(P + "a merge note is unsaved", (await unloadPrevented(page)) === true);
  await page.click('#drawer .dup-card a[href="#DLD-0002"]');
  q = await asked(page);
  check(P + "a merge note: opening the other client asks once", !!q && kitQ(q), JSON.stringify(q));
  if (q) await no(page);
  check(P + "a merge note: Stay keeps it", (await page.evaluate(() => S.cardId)) === "DLD-0001" && (await page.inputValue("#merge-reason")) === "Zz same person");
  await page.click('#drawer .dup-card a[href="#DLD-0002"]');
  if (await asked(page)) await yes(page);
  await page.waitForFunction(() => S.cardId === "DLD-0002"); await drawerIdle(page);
  check(P + "a merge note: Leave opens the other client's page, nothing merged", page.url().endsWith("#DLD-0002") && !calls.some((c) => c.action === "merge") && (await unloadPrevented(page)) === false);
  await page.click("#card-back");
  await page.waitForFunction(() => S.cardId === "DLD-0001"); await drawerIdle(page);
  check(P + "Back from a client opened on another's page returns to that page", page.url().endsWith("#DLD-0001"));
  await page.click("#card-back");
  await page.waitForFunction(() => !S.cardId && !S.ov.length); await settled(page);
  check(P + "and Back once more to the list", !/#/.test(page.url()) && (await page.isVisible("#list-host")));
  // ---- a client opened from another's page, with an empty form open on it: Back lands on the client before
  await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
  await page.evaluate(() => openCard("DLD-0003", "push")); await page.waitForFunction(() => S.cardId === "DLD-0003"); await drawerIdle(page);
  await cardTab(page, "overview");
  await page.click("#drawer .add-note"); await page.waitForSelector("#note-text");
  const stack = await page.evaluate(() => S.ov.join());
  await page.click("#card-back");
  await page.waitForFunction(() => S.cardId === "DLD-0001", null, { timeout: 3000 }).catch(() => {});
  if (await page.evaluate(() => !!S.cardId)) await drawerIdle(page);
  await page.waitForTimeout(150);
  check(P + "an empty note on a client opened from another: Back goes to the client before, not the list",
    stack === "card,card,edit" && (await page.evaluate(() => [S.cardId, S.ov.join(), !!S.edit].join())) === "DLD-0001,card,false" && page.url().endsWith("#DLD-0001") && (await confirms(page)) === 0,
    JSON.stringify({ stack, now: await page.evaluate(() => [S.cardId, S.ov.join(), location.hash]) }));
  await page.evaluate(() => { if (S.cardId) cardBack(); }); await page.waitForFunction(() => !S.cardId && !S.ov.length); await settled(page);
  check(P + "no console errors", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

// Task 3.4-4: the delete rule on the page, the kit's confirm for merge, removals and the Telegram link (in English and
// Russian), the role wording, no first name, and the menu's view leaving a client's page without opening it again.
async function actionSuite(browser) {
  const P = "actions: ";
  const cf = async (page) => { const i = await cfInfo(page); const d = await page.evaluate(() => { const b = document.querySelector(".kit-confirm [data-kit-ok]"); return { danger: b.classList.contains("danger"), body: document.querySelector(".kit-confirm").textContent.replace(/\s+/g, " ") }; }); return { ...i, ...d }; };
  // ---- the built page names no one: "the administrator", and the role wording
  check(P + "no first name of the administrator anywhere in the page", !/Alex|Алекс/.test(BUILT), (BUILT.match(/.{40}(Alex|Алекс).{40}/) || [""])[0]);
  const { ctx, page, calls, errors } = await setup(browser, { width: 1280, height: 800 });
  await settled(page);
  const words = await page.evaluate(() => ["This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.",
    "This client has purchases, so the record cannot be deleted. Merge it into the right record.",
    "Merge {drop} into {keep}?", "Stays", "Closes", "Purchases move", "Remove contact", "Remove date", "Link chat",
    "The kept record takes the other's purchases and fills its blanks from it. The other record is closed and points to the kept one. This cannot be undone here: if a merge was wrong, ask the administrator.",
    "Tick it only when the file needs the numbers. Leave them out when it is going to a brand, an agency or a meeting.",
    "The file carries your name and today's date. The download is logged, and the administrator is told.",
    "Your account can view client records but not change them.", "Set aside…", "Set aside by {by}, {d}", "Restore", "Restored."].filter((k) => !Object.prototype.hasOwnProperty.call(RU, k)));
  check(P + "every new text has its Russian", words.length === 0, words.join(" | "));
  // every category word the database gives a purchase line (crm_category_word, slice 5.2b step 2) has its Russian,
  // and catLabel (insights, the floor's list, the overview) uses it
  const catWords = await page.evaluate(() => {
    const want = { "Ring": "Кольцо", "Necklace / pendant": "Колье / подвеска", "Earrings": "Серьги", "Bracelet": "Браслет", "Watch": "Часы",
      "Strap": "Ремешок", "Clasp": "Застёжка", "Bracelet element": "Элемент браслета", "Cufflinks": "Запонки",
      "Jewellery – other": "Украшения — другое", "Accessory": "Аксессуар" };
    const bad = Object.keys(want).filter((k) => RU[k] !== want[k]);
    setLang("ru"); const shown = Object.keys(want).filter((k) => catLabel(k) !== want[k]); setLang("en");
    return bad.concat(shown.map((k) => "catLabel: " + k));
  });
  check(P + "every category word has its Russian", catWords.length === 0, catWords.join(" | "));
  check(P + "the Russian says \"the administrator\"", await page.evaluate(() => /администратор/.test(RU["The kept record takes the other's purchases and fills its blanks from it. The other record is closed and points to the kept one. This cannot be undone here: if a merge was wrong, ask the administrator."])
    && /администратор/.test(RU["The file carries your name and today's date. The download is logged, and the administrator is told."])));

  // ---- a client with purchases: no Delete; why, and Set aside instead
  await page.click('#list-host [data-id="DLD-0003"]'); await drawerIdle(page);
  await cardTab(page, "cleanup");
  const lines = await page.evaluate(() => S.card.transactions.length);
  check(P + "a client with purchases is not offered Delete", lines > 0 && !(await page.$('#drawer .review [data-act="delete"]')) && !(await page.$("#drawer .review .danger-text")), String(lines));
  check(P + "it says why, and points to merge or set aside", (await page.textContent("#drawer .review .no-delete")).includes("cannot be deleted. Merge it into the right record, or set it aside.")
    && (await page.isVisible('#drawer .review [data-act="set-aside"]')) && (await page.isVisible('#drawer .dups button:has-text("Merge with another record")')));
  await page.click('#drawer .review [data-act="set-aside"]');
  await page.fill("#state-reason", "Zz not reachable");
  await page.click("#drawer .review form.editor button[type=submit]");
  await page.waitForSelector('#drawer .review [data-act="restore"]');
  check(P + "Set aside: done, said with the reason, and Restore is offered", calls.some((c) => c.action === "set_state" && c.state === "parked" && c.id === "DLD-0003")
    && /Set aside by Tester, .*Zz not reachable/.test(norm(await page.textContent("#drawer .review"))) && !(await page.$('#drawer .review [data-act="set-aside"]')));
  check(P + "already set aside: why, and only the merge (not \"or set it aside\")",
    (await page.textContent("#drawer .review .no-delete")) === "This client has purchases, so the record cannot be deleted. Merge it into the right record.",
    await page.textContent("#drawer .review .no-delete"));
  await page.evaluate(() => setLang("ru"));
  check(P + "already set aside, in Russian: without «или отложите»",
    (await page.textContent("#drawer .review .no-delete")) === "У клиента есть покупки, поэтому запись нельзя удалить. Объедините её с верной записью.",
    await page.textContent("#drawer .review .no-delete"));
  await page.evaluate(() => setLang("en"));
  await page.waitForSelector('#drawer .review [data-act="restore"]');
  await page.click('#drawer .review [data-act="restore"]');
  await page.waitForSelector('#drawer .review [data-act="set-aside"]');
  check(P + "Restore puts it back", calls.some((c) => c.action === "set_state" && c.state === "open" && c.id === "DLD-0003") && !/Set aside by/.test(await page.textContent("#drawer .review")));
  // the database's refusal, should it come (a page left open from before): in Russian too
  await page.evaluate(() => setLang("ru"));
  await page.evaluate(() => act("set_state", { state: "deleted", reason: "Zz" }));
  await page.waitForSelector("#drawer .review .form-err");
  check(P + "the database's refusal reads in Russian", (await page.textContent("#drawer .review .form-err")) === "У клиента есть покупки, поэтому запись нельзя удалить. Объедините её с верной записью или отложите.");
  check(P + "in Russian: why, and «Отложить…»", (await page.textContent("#drawer .review .no-delete")).startsWith("У клиента есть покупки") && (await page.textContent('#drawer .review [data-act="set-aside"]')) === "Отложить…");
  await page.evaluate(() => setLang("en"));
  // a record without purchases keeps Delete
  const prs = await page.evaluate(async () => (await call("client_add", { name: "Zz Action Prospect", owner: "Shared (store)", force: true })).client.client_id);
  await page.evaluate((id) => openCard(id), prs); await page.waitForFunction((id) => S.cardId === id, prs); await drawerIdle(page);
  await cardTab(page, "cleanup");
  check(P + "a record without purchases is still offered Delete", (await page.isVisible('#drawer .review [data-act="delete"]')) && !(await page.$("#drawer .review .no-delete")));
  {   // guideline v4: no red button on the page itself; a deleted record can be restored (3.4-4 review)
    const red = (sel) => page.$eval(sel, (n) => { const cs = getComputedStyle(n); return [cs.color, cs.backgroundColor, cs.borderTopColor].some((c) => /rgb\(140, 47, 47\)|rgb\(172, 52, 52\)/.test(c)) || n.classList.contains("danger") || n.classList.contains("danger-text"); });
    const crit = await page.evaluate(() => { const d = document.createElement("i"); d.style.color = "var(--alert)"; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    const isCrit = (sel) => page.$eval(sel, (n, c) => { const cs = getComputedStyle(n); return [cs.color, cs.backgroundColor, cs.borderTopColor].includes(c); }, crit);
    check(P + "Delete… on the page is not red", !(await red('#drawer .review [data-act="delete"]')) && !(await isCrit('#drawer .review [data-act="delete"]')));
    await page.click('#drawer .review [data-act="delete"]');
    await page.waitForSelector("#drawer .review form.editor button[type=submit]");
    const sub = "#drawer .review form.editor button[type=submit]";
    check(P + "the delete form's button is the primary navy one, not red", (await page.$eval(sub, (n) => n.classList.contains("primary") && !n.classList.contains("danger")))
      && !(await red(sub)) && !(await isCrit(sub)) && (await page.textContent(sub)) === "Delete");
    await page.click("#drawer .review form.editor .btn.subtle");
    await page.waitForFunction(() => !S.edit);
  }
  await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.ov.length);

  // ---- merge: the form's button, then one kit confirm (EN), Cancel merges nothing, the verb merges
  const merge = async () => {
    await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
    await cardTab(page, "cleanup");
    await page.click('#drawer .dups button:has-text("Merge with another record")');
    await page.fill("#lookup-ref", "DLD-0002");
    await page.click("#drawer .dups form.editor button[type=submit]");
    await page.waitForSelector("#merge-reason");
  };
  await merge();
  check(P + "merge: the form's own button is not the red one (red lives in the confirm)", !(await page.$("#drawer form.merge .btn.danger")) && (await page.textContent("#drawer form.merge button[type=submit]")) === "Merge…");
  check(P + "merge: the form names the administrator, not a person", (await page.textContent("#drawer form.merge")).includes("if a merge was wrong, ask the administrator."));
  await page.click("#drawer form.merge button[type=submit]");
  let q = await cf(page);
  check(P + "merge: the kit's confirm asks once, names the action, the verb, Cancel focused, red verb", q.n === 1 && /^Merge DLD-000[12] into DLD-000[12]\?$/.test(q.title) && q.ok === "Merge" && q.cancel === "Cancel" && q.focus && q.danger
    && /Stays/.test(q.body) && /Closes/.test(q.body) && /Purchases move/.test(q.body) && /This cannot be undone here\./.test(q.body), JSON.stringify(q));
  check(P + "merge: no second question in the page", !(await page.$("#drawer .confirm-box")) && !(await page.$("#merge-yes")));
  await no(page);
  check(P + "merge: Cancel merges nothing and keeps the form and its note", !calls.some((c) => c.action === "merge") && !!(await page.$("#merge-reason")));
  await page.fill("#merge-reason", "Zz same person");
  await page.click("#drawer form.merge button[type=submit]");
  await yes(page);
  await page.waitForFunction(() => !document.querySelector("#merge-reason"));
  const mc = calls.find((c) => c.action === "merge");
  check(P + "merge: the verb merges, once, with the note", !!mc && calls.filter((c) => c.action === "merge").length === 1 && mc.reason === "Zz same person", JSON.stringify(mc));
  await page.waitForTimeout(150);
  await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.ov.length); await settled(page);

  // ---- a contact and a date removed, and a Telegram chat linked: each through the kit's confirm
  mock.CONTACTS.push({ id: 501, client_id: "DLD-0003", contacted_on: "2026-11-02", by: "Tester", channel: "call", note: "Zz removable", logged_by: "Tester", can_remove: true });
  mock.SUGGESTED["DLD-0003"] = [{ ref: 77, display_name: "Zz Chat Person", match_basis: "pos_name", messages_from_client: 2, messages_from_boutique: 1 }];
  await page.click('#list-host [data-id="DLD-0003"]'); await drawerIdle(page);
  await cardTab(page, "overview");
  await page.click('#drawer .contact-log [data-act="ct-remove"]');
  q = await cf(page);
  check(P + "contact: Remove asks with the kit's confirm, naming the contact", q.n === 1 && q.title === "Remove this contact?" && q.ok === "Remove contact" && q.focus && q.danger && /Phone call/.test(q.body), JSON.stringify(q));
  check(P + "contact: no inline \"Yes, remove\" any more", !(await page.$('#drawer [data-act="ct-yes"]')));
  await no(page);
  check(P + "contact: Cancel removes nothing", !calls.some((c) => c.action === "contact_remove"));
  await page.click('#drawer .contact-log [data-act="ct-remove"]'); await yes(page);
  await page.waitForFunction(() => !document.querySelector('#drawer .contact-log [data-act="ct-remove"]'));
  check(P + "contact: the verb removes it", calls.some((c) => c.action === "contact_remove" && c.contact === 501));
  // Telegram (the Details tab)
  await cardTab(page, "cleanup");
  const link = () => page.$eval('#drawer [data-act="tg-link"]', (b) => b.textContent), says = [await link()];
  await page.evaluate(() => setLang("ru")); says.push(await link()); await page.evaluate(() => setLang("en"));
  check(P + "Telegram: the button says what it does", says.join(" | ") === "Same client: link them | Это тот же клиент: связать", says.join(" | "));
  await page.click('#drawer [data-act="tg-link"]');
  q = await cf(page);
  check(P + "Telegram: link asks with the kit's confirm, primary verb", q.n === 1 && q.title === "Link this chat to DLD-0003?" && q.ok === "Link chat" && q.focus && !q.danger && /Zz Chat Person/.test(q.body), JSON.stringify(q));
  await no(page);
  check(P + "Telegram: Cancel links nothing", !calls.some((c) => c.action === "telegram_link") && !(await page.$('#drawer [data-act="tg-yes"]')));
  await page.click('#drawer [data-act="tg-link"]'); await yes(page);
  await page.waitForFunction(() => !document.querySelector('#drawer [data-act="tg-link"]'));
  check(P + "Telegram: the verb links it", calls.some((c) => c.action === "telegram_link" && c.chat === 77));
  await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.ov.length); await settled(page);
  // ---- Back while a kit confirm is open over the client's page: the confirm goes as Cancel with the page (3.4-4 review)
  {
    await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
    await cardTab(page, "overview");
    const before = calls.filter((c) => c.action === "date_remove").length;
    await page.click('#drawer [data-act="dt-remove"]');
    await page.waitForSelector(CF);
    await page.goBack();
    await page.waitForFunction(() => !S.cardId && !S.ov.length, null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(150);
    check(P + "Back with a confirm open: the client's page and the confirm both go, nothing removed",
      !(await page.$(CF)) && (await page.evaluate(() => !S.cardId && !S.ov.length && !kitDlgOpen())) && (await page.isVisible("#list-host"))
      && calls.filter((c) => c.action === "date_remove").length === before, JSON.stringify(await page.evaluate(() => [S.cardId, S.ov.join(), kitDlgOpen()])));
    await settled(page);
  }
  // ---- offline: what pins under the bar moves down with it, under the network banner (3.4-4 review)
  {
    // the banner is a band in the kit's pinned block since 24 Dec 2026 (slice 6.5b): net, its height; topH, the block's
    const tops = () => page.waitForTimeout(150).then(() => page.evaluate(() => {
      const px = (v) => parseFloat(v) || 0, q = (sel) => { const n = document.querySelector(sel); return n ? px(getComputedStyle(n).top) : null; };
      const high = (sel) => { const n = document.querySelector(sel); return n ? Math.round(n.getBoundingClientRect().height) : 0; };
      return { net: high(".kit-top #net"), topH: high(".kit-top"), barH: high("#toolbar"), tabs: q("#drawer .card-tabs"), toolbar: q(".toolbar"), th: q("table.clients thead th") };
    }));
    const down = () => page.evaluate(() => { window.__up = window.__up || netUp; netUp = () => {}; S.offline = true; renderNet(); });      // an answer on its way does not take it back
    await down();
    const l = await tops();
    check(P + "offline: the list's filter bar and column headings sit under the banner too", l.net === 36 && l.topH === 104 + l.net + 1 && l.toolbar === l.topH && l.th === l.topH + l.barH, JSON.stringify(l));
    await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page); await down();
    const t = await tops();
    check(P + "offline: the client's tabs pin under the bar and the banner", t.net === 36 && t.topH === 56 + t.net && t.tabs === t.topH, JSON.stringify(t));
    await page.evaluate(() => { netUp = window.__up; S.offline = false; renderNet(); });
    await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.ov.length); await settled(page);
  }
  // a date, in Russian
  await page.evaluate(() => setLang("ru"));
  await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
  await cardTab(page, "overview");
  const nDates = await page.$$eval('#drawer [data-act="dt-remove"]', (ns) => ns.length);
  await page.click('#drawer [data-act="dt-remove"]');
  q = await cf(page);
  check(P + "date (ru): the kit's confirm in Russian", q.n === 1 && q.title === "Удалить эту дату?" && q.ok === "Удалить дату" && q.cancel === "Отмена" && q.focus && q.danger, JSON.stringify(q));
  await yes(page);
  await page.waitForFunction((n) => document.querySelectorAll('#drawer [data-act="dt-remove"]').length === n - 1, nDates);
  check(P + "date (ru): the verb removes it", calls.some((c) => c.action === "date_remove"));
  await cardTab(page, "cleanup");
  await page.click('#drawer .dups button:has-text("Объединить с другой записью")');
  await page.fill("#lookup-ref", "DLD-0004");
  await page.click("#drawer .dups form.editor button[type=submit]");
  await page.waitForSelector("#merge-reason");
  await page.click("#drawer form.merge button[type=submit]");
  q = await cf(page);
  check(P + "merge (ru): the kit's confirm in Russian", q.n === 1 && /^Объединить DLD-000[14] в DLD-000[14]\?$/.test(q.title) && q.ok === "Объединить" && q.cancel === "Отмена" && /Остаётся/.test(q.body) && /Покупки переходят/.test(q.body), JSON.stringify(q));
  {   // the title keeps the direction: the record that closes, «в» the one that stays (3.4-4 review)
    const t = /^Объединить (DLD-\d{4}) в (DLD-\d{4})\?$/.exec(q.title) || [];
    check(P + "merge (ru): the title reads «Объединить {closes} в {stays}?»", !!t[1] && new RegExp("Остаётся\\s*" + t[2]).test(q.body) && new RegExp("Закрывается\\s*" + t[1]).test(q.body), q.title + " | " + q.body);
  }
  await no(page);
  check(P + "merge (ru): the form names «администратор»", (await page.textContent("#drawer form.merge")).includes("обратитесь к администратору"));
  await page.evaluate(() => { S.edit = null; popOverlay("edit"); renderDrawer(); });
  await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.ov.length); await settled(page);
  await page.evaluate(() => setLang("en"));
  check(P + "no console errors", errors.length === 0, errors.join(" | "));
  await ctx.close();

  // ---- a viewer: the role wording, as in the other tools
  {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "viewer" });
    await settled(page);
    await page.click('#list-host [data-id="DLD-0003"]'); await drawerIdle(page);
    await cardTab(page, "cleanup");
    check(P + "viewer: the role wording, no name", (await page.textContent("#drawer .readonly-note")) === "Your account can view client records but not change them.");
    // a set-aside record: the viewer is told so, with the reason, and is not offered Restore (3.4-4 review)
    mock.handle({ action: "set_state", token: mock.signIn("demo").token, id: "DLD-0003", state: "parked", reason: "Zz away for the winter" });
    await page.evaluate(() => openCard("DLD-0003", "none")); await page.waitForFunction(() => S.card && S.card.client.record_state === "parked"); await drawerIdle(page);
    await cardTab(page, "cleanup");
    check(P + "viewer: a set-aside record says so, with the reason", /Set aside by Tester, .*Zz away for the winter/.test(norm(await page.textContent("#drawer .review .banner")))
      && !(await page.$('#drawer .review [data-act="restore"]')) && (await page.isVisible("#drawer .readonly-note")), norm(await page.textContent("#drawer .review")));
    mock.handle({ action: "set_state", token: mock.signIn("demo").token, id: "DLD-0003", state: "open" });
    await page.evaluate(() => openCard("DLD-0003", "none")); await page.waitForFunction(() => S.card && S.card.client.record_state === "open"); await drawerIdle(page);
    await page.evaluate(() => setLang("ru"));
    check(P + "viewer (ru): the role wording", (await page.textContent("#drawer .readonly-note")) === "Ваша учётная запись может просматривать данные клиентов, но не изменять их.");
    check(P + "viewer: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- a phone: a view chosen in the menu (the kit's since 24 Dec 2026: the CRM's own went, slice 6.5b) while a client's page is open closes it and does not open it again
  {
    const { ctx, page, calls, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await settled(page);
    await page.click('#list-host [data-id="DLD-0003"]'); await drawerIdle(page);
    await page.evaluate(() => { window.__opens = []; const o = openCard; openCard = function (id, how) { window.__opens.push(id + ":" + how); return o.apply(this, arguments); }; });
    const c0 = calls.filter((c) => c.action === "client").length;
    await page.click("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu");
    await page.click('#kit-menu [data-part=sections] a:has-text("Insights")');
    await page.waitForFunction(() => S.view === "insights" && !S.cardId && !S.ov.length);
    await page.waitForTimeout(300);
    const opens = await page.evaluate(() => window.__opens);
    check(P + "phone menu: a view closes the client's page and does not open it again", opens.length === 0 && calls.filter((c) => c.action === "client").length === c0 && !/#/.test(page.url()), JSON.stringify(opens));
    // with a typed note: the question once, then the view
    await page.evaluate(() => setView("clients")); await settled(page);
    await page.click('#list-host [data-id="DLD-0003"]'); await drawerIdle(page);
    await page.click("#drawer .add-note"); await page.waitForSelector("#note-text");
    await page.fill("#note-text", "Zz typed");
    await page.evaluate(() => kitShellOpen()); await page.waitForSelector("#kit-menu");      // the panel is over the bar: no finger opens the menu then
    await page.evaluate(() => document.querySelector('#kit-menu [data-kit-key="sec:2"]').click());
    q = await cfInfo(page);
    check(P + "phone menu with a typed note: asks once", kitQ(q), JSON.stringify(q));
    await yes(page);
    await page.waitForFunction(() => S.view === "insights" && !S.cardId && !S.ov.length);
    await page.waitForTimeout(300);
    check(P + "phone menu: Leave goes to the view, no second question", (await page.evaluate(() => document.querySelectorAll(".kit-confirm").length)) === 0 && !calls.some((c) => c.action === "add_note"));
    // the kit's menu: the section for the view in use, from a client's page with typing, asks once and leads to the list
    await page.evaluate(() => setView("clients")); await settled(page);
    await page.click('#list-host [data-id="DLD-0003"]'); await drawerIdle(page);
    await page.click("#drawer .add-note"); await page.waitForSelector("#note-text");
    await page.fill("#note-text", "Zz typed");
    await page.evaluate(() => document.querySelector("header.kit-head .kit-burger").click()); await page.waitForSelector("#kit-menu");
    await page.evaluate(() => document.querySelector('#kit-menu [data-kit-key="sec:0"]').click());
    q = await cfInfo(page);
    check(P + "kit menu, the view in use, with a typed note: asks once", kitQ(q), JSON.stringify(q));
    await yes(page);
    await page.waitForFunction(() => S.view === "clients" && !S.cardId && !S.ov.length); await page.waitForTimeout(300);
    check(P + "kit menu: Leave goes to the list, no second question", (await page.evaluate(() => document.querySelectorAll(".kit-confirm").length)) === 0 && (await page.isVisible("#list-host")));
    // a panel from the bottom sits above the client page's bar and tabs (Codex, PR 93): its title and Close are on top
    await page.evaluate(() => setView("clients")); await settled(page);
    await page.click('#list-host [data-id="DLD-0003"]'); await drawerIdle(page);
    await page.click("#drawer .add-note"); await page.waitForSelector(".sheet .sheet-head .close");
    const onTop = await page.evaluate(() => {
      const hit = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!t && !!t.closest(".sheet"); };
      const sh = getComputedStyle(document.querySelector(".sheet"));
      return { close: hit(".sheet .sheet-head .close"), title: hit("#sheet-title"), square: sh.borderTopLeftRadius === "0px", shadow: sh.boxShadow };
    });
    check(P + "phone panel: title and Close above the bar and tabs, square, no shadow", onTop.close && onTop.title && onTop.square && onTop.shadow === "none", JSON.stringify(onTop));
    check(P + "phone menu: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
}

// 3.4-2: the brand from the Catalogue at read time, and the ticket button. The stand-in gives the lines as crm_lines

module.exports = async (run, browser) => {
  // address, full width, Back, refresh, the unsaved question on notes, contacts and the merge's note
  await run("client page", () => pageSuite(browser));
  // 3.4-4: delete with purchases, the kit's confirms, the role wording, the menu leaving a client's page
  await run("client actions", () => actionSuite(browser));
};
