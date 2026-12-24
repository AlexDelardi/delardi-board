// The CRM's checks, "Leave without saving?": typed text and every way out.
// Run by qa/test.js: node qa/test.js unsaved
const { mock, gates, handedOver, check, setup, settled, drawerIdle, cardTab, CF, yes, no, cfInfo, REASON_BTN, kitQ } = require("./lib");

// form, the add form with anything filled. Each way out asks once; Stay keeps the text and the place; Leave drops it.
async function unsavedSuite(browser, phone) {
  const P = phone ? "unsaved phone: " : "unsaved: ";
  const { ctx, page, calls, errors } = await setup(browser, phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, phone ? { touch: true } : {});
  await settled(page);
  const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  // a scrim may cover the bar: a click is sent to the element itself, as Enter on it with the keyboard would
  const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
  const here = () => page.evaluate(() => ({ url: location.href, len: history.length, depth: (history.state && history.state.depth) || 0, ov: S.ov.join(), card: S.cardId }));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const ids = await page.$$eval("#list-host [data-id]", (ns) => [...new Set(ns.map((n) => n.dataset.id))]);
  const openCardOf = async (id) => { await page.click(`#list-host [data-id="${id}"]`); await drawerIdle(page); };
  const editField = async (f) => { await cardTab(page, "cleanup"); await page.click(`#drawer button[data-field="${f}"]`); await page.waitForSelector("#fe-other"); };
  const closeAll = async () => { await page.evaluate(() => { if (S.add) closeAddClient(); else if (S.cardId) closeCard(); }); await page.waitForFunction(() => !S.cardId && !S.add && !S.ov.length); };
  const burger = async (key) => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap(`#kit-menu [data-kit-key${key}]`); };
  const lock = async () => (phone ? burger('="lock"') : tap("header.kit-head [data-part=lock]"));

  // ---- a card field
  await openCardOf(ids[0]);
  await editField("name");
  const saved = await page.inputValue("#fe-other");
  check(P + "a field opened and not changed is not unsaved", (await unloadPrevented()) === false);
  await page.fill("#fe-other", saved + " Zz");
  check(P + "a field changed from its saved value is unsaved (the browser warns on close)", (await unloadPrevented()) === true);
  await page.fill("#fe-other", saved);
  check(P + "typed back to the saved value: not unsaved (by value)", (await unloadPrevented()) === false);
  await page.fill("#fe-other", "Zz typed");
  await page.focus("#fe-other");
  const at = await here();
  const ways = [
    ["the page's Back", () => tap("#card-back")],
    ["Escape", async () => { await page.focus("#fe-other"); await page.keyboard.press("Escape"); }],
    ["a card tab", () => tap('#drawer .card-tab[data-tab="overview"]')],
    ["another client", () => page.evaluate((id) => { openCard(id); }, ids[1])],
    ["the wordmark", () => tap("header.kit-head .kit-brand")],
    ["a tool in the burger", () => burger('^="tool:"')],
    ["a section in the burger", () => burger('="sec:1"')],
    ["Lock", lock],
  ];
  if (phone) ways.unshift(["the panel's Close", () => tap("#drawer .sheet .close")], ["the panel's scrim", () => tap("#drawer .sheet-scrim")]);
  else ways.push(["another section in the burger", () => burger('="sec:2"')]);      // a view tab until 24 Dec 2026: a client's page has its own tabs only (slice 6.5b)
  for (const [name, how] of ways) {
    await how();
    const q = await cfInfo(page);
    check(P + name + " asks once, with the kit's question", kitQ(q), q);
    await no(page);
    const now = await here();
    check(P + "Stay on " + name + " keeps the text, the card and the place", (await page.inputValue("#fe-other").catch(() => null)) === "Zz typed" && same(now, at)
      && (await gates(page)).length === 0 && (await page.evaluate(() => S.view)) === "clients" && (await page.evaluate(() => S.cardTab)) === "cleanup", { now, at });
  }
  // the browser's Back (and the phone's back arrow): asks once; Stay leaves the address, the history and the form as they were
  await page.goBack().catch(() => {});
  check(P + "Back asks once", kitQ(await cfInfo(page)));
  await page.goBack().catch(() => {});                   // a second Back while it is asked: held, no second question
  check(P + "a second Back while it is asked adds no question", (await confirms()) === 1);
  await no(page); await page.waitForTimeout(150);
  const afterStay = await here();
  check(P + "Stay on Back keeps the address, the history, the overlays and the text", same(afterStay, at) && (await page.inputValue("#fe-other")) === "Zz typed", { at, afterStay });
  check(P + "after Stay on Back it is still unsaved", (await unloadPrevented()) === true);
  // a Back while another way out's question is open (the page's Back button): held, no second question; that question decides
  await tap("#card-back");
  await cfInfo(page);
  await page.goBack().catch(() => {});
  await page.waitForTimeout(150);
  check(P + "a Back while the page's Back is asked adds no question and does not move", (await confirms()) === 1 && (await here()).url === at.url);
  await no(page); await page.waitForTimeout(150);
  check(P + "Stay then keeps the address, the history and the text", same(await here(), at) && (await page.inputValue("#fe-other")) === "Zz typed", await here());
  await page.goBack().catch(() => {});
  await cfInfo(page); await yes(page);
  await page.waitForFunction(() => !document.querySelector("#fe-other"));
  await page.waitForTimeout(150);
  const afterLeave = await here();
  check(P + "Leave on Back goes back one step: the form closes, the card stays", afterLeave.url === at.url && afterLeave.depth === at.depth - 1 && afterLeave.ov === "card"
    && afterLeave.card === ids[0] && (await confirms()) === 0, { at, afterLeave });
  check(P + "after Leave on Back nothing is unsaved", (await unloadPrevented()) === false);
  // a change made by a choice alone (the gender list): Back asks all the same
  await editField("gender");
  const g0 = await page.inputValue("#fe-other");
  await page.selectOption("#fe-other", g0 === "F" ? "M" : "F");
  check(P + "a choice alone (the gender list) makes the field unsaved", (await unloadPrevented()) === true);
  const atG = await here();
  await page.goBack().catch(() => {});
  check(P + "after a choice alone, Back asks once", kitQ(await cfInfo(page)));
  await no(page); await page.waitForTimeout(150);
  check(P + "Stay on Back after a choice keeps the address, the history and the choice", same(await here(), atG) && (await page.inputValue("#fe-other")) !== g0);
  // Leave on the page's Back: the page closes, nothing is saved, nothing asks again
  await tap("#card-back");
  await cfInfo(page); await yes(page);
  await page.waitForFunction(() => !S.cardId);
  await page.waitForTimeout(150);
  const closed = await here();
  check(P + "Leave on the page's Back goes to the list and saves nothing", closed.depth === 0 && closed.ov === "" && !/#/.test(closed.url) && (await confirms()) === 0
    && !calls.some((c) => c.action === "resolve_field") && (await unloadPrevented()) === false, closed);
  // Leave on another client: that client opens, the typing is gone
  await openCardOf(ids[0]); await editField("name"); await page.fill("#fe-other", "Zz typed");
  await page.evaluate((id) => { openCard(id); }, ids[1]);
  await cfInfo(page); await yes(page);
  await page.waitForFunction((id) => S.cardId === id && location.hash === "#" + id, ids[1]);
  await drawerIdle(page); await page.waitForTimeout(150);
  check(P + "Leave on another client opens it and drops the typing", !(await page.$("#fe-other")) && (await confirms()) === 0 && (await unloadPrevented()) === false
    && (await page.evaluate(() => S.edit)) === null, await here());
  // Leave on a card tab: the tab shows, the form is gone
  await editField("name"); await page.fill("#fe-other", "Zz typed");
  await tap('#drawer .card-tab[data-tab="history"]');
  await cfInfo(page); await yes(page);
  await page.waitForSelector('#drawer .card-tab[data-tab="history"][aria-selected=true]');
  await page.waitForTimeout(150);
  check(P + "Leave on a card tab shows it and drops the typing", (await page.evaluate(() => S.edit)) === null && (await unloadPrevented()) === false && (await here()).ov === "card");
  // Leave on a section of the kit's menu: the view changes in place, the typing is gone
  await editField("name"); await page.fill("#fe-other", "Zz typed");
  await burger('="sec:1"');
  await cfInfo(page); await yes(page);
  await page.waitForFunction(() => S.view !== "clients");
  await page.waitForTimeout(200);
  check(P + "Leave on a section shows that view in place and drops the typing", (await page.evaluate(() => S.edit)) === null && (await unloadPrevented()) === false && (await confirms()) === 0);
  await closeAll();
  await burger('="sec:0"'); await page.waitForFunction(() => S.view === "clients"); await settled(page);
  if (!phone) {
    await openCardOf(ids[0]); await editField("name"); await page.fill("#fe-other", "Zz typed");
    await tap('.kit-tab[data-view="insights"]');
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => S.view === "insights");
    await page.waitForTimeout(150);
    check(P + "Leave on a view tab shows the view and drops the typing", (await page.evaluate(() => S.edit)) === null && (await unloadPrevented()) === false && (await confirms()) === 0);
    await closeAll();
    await tap('.kit-tab[data-view="clients"]'); await settled(page);
  }
  // after a failed save it still asks; after a save nothing does
  const failed = "Zz failed save" + (phone ? " on a phone" : "");   // the desktop run saved its own value
  await openCardOf(ids[0]); await editField("name");
  await page.fill("#fe-other", failed);
  await page.check('#drawer input[name="fe-basis"][value="client"]');
  mock.failNext = "resolve_field";
  await page.click("#drawer form.editor button[type=submit]");
  await page.waitForSelector("#drawer .form-err");
  check(P + "after a failed save the field is still unsaved", (await unloadPrevented()) === true && (await page.inputValue("#fe-other")) === failed);
  await tap("#card-back");
  check(P + "after a failed save Back still asks", kitQ(await cfInfo(page)));
  await no(page);
  await page.click("#drawer form.editor button[type=submit]");
  await page.waitForFunction(() => !document.querySelector("#fe-other"));
  check(P + "after a save nothing is unsaved", (await unloadPrevented()) === false);
  await tap("#card-back"); await page.waitForTimeout(150);
  check(P + "after a save Back goes at once", (await confirms()) === 0 && !(await page.evaluate(() => S.cardId)));
  await page.waitForFunction(() => !S.ov.length);

  // ---- the delete form's reason
  await openCardOf(ids[0]); await cardTab(page, "cleanup");
  await page.click(REASON_BTN);
  await page.waitForSelector("#state-reason");
  check(P + "the delete form with no reason is not unsaved", (await unloadPrevented()) === false);
  await page.fill("#state-reason", "Zz test entry");
  check(P + "a reason typed in the delete form is unsaved", (await unloadPrevented()) === true);
  const atR = await here();
  await page.focus("#state-reason"); await page.keyboard.press("Escape");
  check(P + "the delete form: Escape asks once", kitQ(await cfInfo(page)));
  await no(page);
  check(P + "the delete form: Stay keeps the reason and the focus", (await page.inputValue("#state-reason")) === "Zz test entry"
    && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "state-reason");
  await page.goBack().catch(() => {});
  check(P + "the delete form: Back asks once", kitQ(await cfInfo(page)));
  await no(page); await page.waitForTimeout(150);
  check(P + "the delete form: Stay on Back keeps the address, the history and the reason", same(await here(), atR) && (await page.inputValue("#state-reason")) === "Zz test entry");
  await page.goBack().catch(() => {});
  await cfInfo(page); await yes(page);
  await page.waitForFunction(() => !document.querySelector("#state-reason"));
  await page.waitForTimeout(150);
  const afterR = await here();
  check(P + "the delete form: Leave on Back closes the form, the card stays, nothing is deleted", afterR.depth === atR.depth - 1 && afterR.card === ids[0]
    && !calls.some((c) => c.action === "set_state") && (await unloadPrevented()) === false && (await confirms()) === 0, { atR, afterR });
  await closeAll();

  // ---- the add form
  await tap(phone ? '.toolbar [data-act="add-client"]' : '.toolbar [data-act="add-client"]');
  await page.waitForSelector("#addwrap .addbox");
  check(P + "the add form with nothing filled is not unsaved", (await unloadPrevented()) === false);
  const own0 = await page.inputValue("#add-owner");
  const other = await page.$eval("#add-owner", (s, v) => [...s.options].map((o) => o.value).find((x) => x !== v), own0);
  await page.selectOption("#add-owner", other);
  check(P + "the add form: a choice alone (the owner) makes it unsaved", (await unloadPrevented()) === true);
  await page.selectOption("#add-owner", own0);
  check(P + "the add form: the owner put back is not unsaved", (await unloadPrevented()) === false);
  await page.check('#addwrap input[name="add-g"][value="F"]');
  check(P + "the add form: a choice alone (who they are) makes it unsaved", (await unloadPrevented()) === true);
  await page.fill("#add-name", "Zz New Client");
  const atA = await here();
  for (const [name, how] of [["Escape", async () => { await page.focus("#add-name"); await page.keyboard.press("Escape"); }],
    ["Close", () => tap("#addwrap .close")], ["the scrim", () => tap("#addwrap .add-scrim")], ["Lock", lock]]) {
    await how();
    const q = await cfInfo(page);
    check(P + "the add form: " + name + " asks once", kitQ(q), q);
    await no(page);
    check(P + "the add form: Stay on " + name + " keeps the form, the text and the place", (await page.inputValue("#add-name")) === "Zz New Client" && same(await here(), atA) && (await gates(page)).length === 0);
  }
  await page.goBack().catch(() => {});
  check(P + "the add form: Back asks once", kitQ(await cfInfo(page)));
  await no(page); await page.waitForTimeout(150);
  check(P + "the add form: Stay on Back keeps the address, the history and the text", same(await here(), atA) && (await page.inputValue("#add-name")) === "Zz New Client");
  await page.goBack().catch(() => {});
  await cfInfo(page); await yes(page);
  await page.waitForSelector("#addwrap", { state: "detached" });
  await page.waitForTimeout(150);
  const afterA = await here();
  check(P + "the add form: Leave on Back closes it, one step back, nothing added", afterA.depth === atA.depth - 1 && afterA.ov === "" && (await unloadPrevented()) === false
    && !calls.some((c) => c.action === "client_add") && (await confirms()) === 0, { atA, afterA });
  // a refused add stays unsaved; the record it names opens after the question
  await tap(phone ? '.toolbar [data-act="add-client"]' : '.toolbar [data-act="add-client"]');
  await page.waitForSelector("#addwrap .addbox");
  await page.fill("#add-name", "Zz New Client");
  await page.fill("#add-phone", "+998 90 123 00 00");
  await page.click("#addwrap button[type=submit]");
  await page.waitForSelector('#addwrap [data-act="add-force"]');
  check(P + "the add form: refused by the server, it is still unsaved", (await unloadPrevented()) === true);
  await tap('#addwrap .actions [data-open="DLD-0001"]');
  check(P + "the add form: opening the record on file asks once", kitQ(await cfInfo(page)));
  await no(page);
  check(P + "the add form: Stay keeps the form", (await page.inputValue("#add-name")) === "Zz New Client");
  await tap('#addwrap .actions [data-open="DLD-0001"]');
  await cfInfo(page); await yes(page);
  await page.waitForFunction(() => S.cardId === "DLD-0001" && !S.add);
  await page.waitForTimeout(150);
  check(P + "the add form: Leave opens the record and drops the form", (await unloadPrevented()) === false && (await confirms()) === 0);
  await closeAll();

  // ---- Leave on Lock: locked, nothing saved, nothing asks again
  await openCardOf(ids[0]); await editField("name"); await page.fill("#fe-other", "Zz typed");
  await lock();
  await cfInfo(page); await yes(page);
  await handedOver(page);
  check(P + "Leave on Lock locks, saves nothing and leaves nothing unsaved", (await gates(page)).join() === "crm" && (await unloadPrevented()) === false
    && !calls.some((c) => c.action === "resolve_field" && c.value === "Zz typed") && (await confirms()) === 0);
  check(P + "no console errors", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

// Unsaved typing, round 2: the open card's own row on the iPad split view; a second form on the same card (field →
// another field, field → Delete…, reason → a field); a card typed into the address bar. A question that does not come
// is a failed check, not a stop.
async function unsavedMoreSuite(browser, size, touch) {
  const P = "unsaved " + size.width + "px: ";
  const { ctx, page, errors } = await setup(browser, size, touch ? { touch: true } : {});
  await settled(page);
  const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
  const here = () => page.evaluate(() => ({ url: location.href, len: history.length, depth: (history.state && history.state.depth) || 0, ov: S.ov.join(), card: S.cardId }));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const asked = () => page.waitForSelector(CF, { timeout: 1500 }).then(() => cfInfo(page)).catch(() => null);
  const focusId = () => page.evaluate(() => document.activeElement && document.activeElement.id);
  const edit = () => page.evaluate(() => S.edit && { kind: S.edit.kind, field: S.edit.field || null });
  const ids = await page.$$eval("#list-host [data-id]", (ns) => [...new Set(ns.map((n) => n.dataset.id))]);
  await page.click(`#list-host [data-id="${ids[0]}"]`); await drawerIdle(page);
  const editField = async (f) => { await cardTab(page, "cleanup"); await page.click(`#drawer button[data-field="${f}"]`); await page.waitForSelector("#fe-other"); };

  // ---- the iPad: the client is a page of its own, the list is not beside it (the split view went with the side sheet)
  if (touch) {
    check(P + "no list beside the client's page", await page.evaluate(() => !document.body.classList.contains("split")
      && !document.querySelector("#list-host").getClientRects().length && document.querySelector("#drawer").getBoundingClientRect().width === innerWidth));
    // the same client asked again (its address set once more) with typing: nothing to ask, nothing lost
    await editField("name");
    await page.fill("#fe-other", "Zz typed"); await page.focus("#fe-other");
    const at = await here();
    await page.evaluate((id) => openCard(id), ids[0]);
    await page.waitForTimeout(300);
    check(P + "the open client asked again asks nothing and keeps the form, the text and the place", (await confirms()) === 0
      && (await page.inputValue("#fe-other").catch(() => null)) === "Zz typed" && same(await here(), at) && ((await edit()) || {}).field === "name");
    if (await confirms()) await no(page);
    await page.evaluate(() => { S.edit = null; popOverlay("edit"); renderDrawer(); });
    await page.waitForFunction(() => S.ov.join() === "card");
  }

  // ---- a second form on the same card: asks once; Stay keeps the form, the text and the focus; Leave opens the new one clean
  await cardTab(page, "cleanup");
  const other = await page.$$eval("#drawer button[data-field]", (ns) => ns.map((n) => n.dataset.field).find((f) => f !== "name"));
  const second = async (name, typeIt, typedSel, typed, kindWas, openNew, isNew) => {
    await typeIt();
    const at = await here();
    await openNew();
    const q = await asked();
    check(P + name + ": asks once, with the kit's question", !!q && kitQ(q), JSON.stringify(q));
    if (!q) { await page.waitForTimeout(150); return; }
    await no(page); await page.waitForTimeout(100);
    check(P + name + ": Stay keeps the form, the text, the focus and the place", (await page.inputValue(typedSel).catch(() => null)) === typed
      && (await focusId()) === typedSel.slice(1) && [].concat(kindWas).includes(((await edit()) || {}).kind) && same(await here(), at), JSON.stringify({ at, now: await here() }));
    await openNew();
    const q2 = await asked();
    if (!q2) { check(P + name + ": Leave opens the new form clean", false, "no question the second time"); return; }
    await yes(page); await page.waitForTimeout(150);
    const e = await edit();
    check(P + name + ": Leave opens the new form clean, with no new history step", isNew(e) && (await unloadPrevented()) === false
      && same(await here(), at) && (await confirms()) === 0, JSON.stringify({ e, at, now: await here() }));
  };
  await second("a field → another field's Edit", async () => { await editField("name"); await page.fill("#fe-other", "Zz typed"); await page.focus("#fe-other"); },
    "#fe-other", "Zz typed", "field", () => page.click(`#drawer button[data-field="${other}"]`), (e) => e && e.kind === "field" && e.field === other);
  await page.evaluate(() => { S.edit = null; popOverlay("edit"); renderDrawer(); });
  await page.waitForFunction(() => S.ov.join() === "card");
  await second("a field → Delete…", async () => { await editField("name"); await page.fill("#fe-other", "Zz typed"); await page.focus("#fe-other"); },
    "#fe-other", "Zz typed", "field", () => page.click(REASON_BTN), (e) => e && (e.kind === "delete" || e.kind === "park"));
  check(P + "a field → Delete…: the reason starts empty", (await page.inputValue("#state-reason").catch(() => null)) === "");
  await second("a reason → a field's Edit", async () => { await page.waitForSelector("#state-reason"); await page.fill("#state-reason", "Zz reason"); await page.focus("#state-reason"); },
    "#state-reason", "Zz reason", ["delete", "park"], () => page.click(`#drawer button[data-field="name"]`), (e) => e && e.kind === "field" && e.field === "name");

  // ---- a card typed into the address bar (a new hash): asks once; Stay puts the address back and adds no step of its own
  if (!touch) {
    await page.fill("#fe-other", "Zz typed"); await page.focus("#fe-other");
    const at = await here();
    await page.evaluate((id) => { location.hash = "#" + id; }, ids[1]);
    const q = await asked();
    check(P + "a card typed into the address bar asks once", !!q && kitQ(q), JSON.stringify(q));
    if (q) {
      await no(page); await page.waitForTimeout(150);
      const now = await here();
      check(P + "Stay on a typed address puts the address back; the history grows by the browser's one step only",
        now.url === at.url && now.len === at.len + 1 && now.ov === at.ov && now.card === at.card && (await page.inputValue("#fe-other")) === "Zz typed", JSON.stringify({ at, now }));
      await page.evaluate((id) => { location.hash = "#" + id; }, ids[1]);
      if (await asked()) {
        await yes(page);
        await page.waitForFunction((id) => S.cardId === id, ids[1]); await drawerIdle(page); await page.waitForTimeout(150);
        const gone = await here();
        check(P + "Leave on a typed address opens that card and drops the typing", gone.url.endsWith("#" + ids[1]) && gone.len === now.len + 1
          && (await page.evaluate(() => S.edit)) === null && (await unloadPrevented()) === false && (await confirms()) === 0, JSON.stringify({ now, gone }));
      } else check(P + "Leave on a typed address opens that card and drops the typing", false, "no question the second time");
    }
  }
  check(P + "no console errors", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

// The client's page (slice 3.4, 12 Dec 2026): the address #DLD-0003 / #PRS-343 opens the client as a page of its own,
// full width on every size; Back (the page's and the browser's) goes to the list as it was left (filters, scroll), or to
// the list when the page came from a link, a refresh or another tool; the unsaved question covers the note, the contact

module.exports = async (run, browser) => {
  // on a desktop and on a phone (390 px, its own panel mode and back arrow)
  await run("unsaved desktop", () => unsavedSuite(browser, false));
  await run("unsaved phone", () => unsavedSuite(browser, true));
  // the iPad split view (touch) and a desktop: the open card's own row, a second form, a typed address
  await run("unsaved more, iPad", () => unsavedMoreSuite(browser, { width: 1180, height: 820 }, true));
  await run("unsaved more, desktop", () => unsavedMoreSuite(browser, { width: 1440, height: 900 }, false));
};
