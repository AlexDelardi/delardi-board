// The CRM's checks, rights (6.5a, A3): with the right a button is there and works, without it it is not on the page.
// Three people: the tester may edit and download, the sales person may edit, the viewer may neither.
// Run by qa/test.js: node qa/test.js rights
const { mock, BUILT, PAGE_URL, check, settled, drawerIdle, cardTab, grabDownload, partsOf, yes } = require("./lib");
const { open, go, tap } = require("./forms");

const RICH = mock.RICH_ID, BARE = mock.BARE_ID;          // purchases, a chat and a missed request; neither
const SAVE = "#drawer form.editor button[type=submit]";
const chat = () => { mock.SUGGESTED[RICH] = [{ ref: 801, display_name: "Zz Chat One", match_basis: "pos_name", messages_from_client: 2, messages_from_boutique: 1 }]; };
const has = async (page, sel) => (await page.$$(sel)).length;
const last = (calls, action) => calls.filter((c) => c.action === action).pop() || null;
const done = (page) => page.waitForFunction(() => !S.edit && !S.busy && !S.popping);
const more = async (page) => { await cardTab(page, "overview"); if (!(await page.$("#ov-more"))) await tap(page, "#drawer .ov-more-btn"); await page.waitForSelector("#ov-more"); };
// every button of the client's page that changes something, over all its tabs and the full record; an editor's page is
// asked for each of them first, so that a name that finds nothing is not taken for a right that is kept
const RESTORE = ".review .banner.critical ~ .actions button";      // on a deleted record
const CHANGES = { cleanup: ["button[data-field]", ".dups:not(.tg-sugg) button", '[data-act="delete"]', '[data-act="set-aside"]', '[data-act="restore"]', RESTORE, '[data-act="tg-link"]', '[data-act="tg-reject"]', ".review .actions button"],
  purchases: ["[data-missed] button"], history: [".drawer-body button"],
  overview: ["#ov-more .inline-btn", ".contact-sec .aside-btn", ".row-edit", ".add-chip", '[data-act="dt-remove"]', '[data-act="ct-remove"]', ".log-contact", ".add-note"] };
async function changes(page) {
  const out = {};
  for (const tab of ["cleanup", "purchases", "history", "overview"]) {
    if (tab === "overview") await more(page); else await cardTab(page, tab);
    for (const s of CHANGES[tab]) { const n = await has(page, "#drawer " + s); if (n) out[s] = n; }
  }
  return out;
}

module.exports = async (run, browser) => {
  for (const phone of [false, true]) {
    const at = phone ? " 390" : " 1280";
    await run("rights: who may not edit" + at, async () => {
      const P = "rights, a viewer" + at + ": ";
      chat();
      // four records: purchases with a chat, neither, one set aside and one deleted; a contact that may still be taken back
      const rep = mock.signIn("rep").token, put = (id, state) => Object.assign(mock.record(id), { record_state: state, state_by: "Zz Rep A.", state_at: "2026-12-01T09:00:00Z", state_reason: "Zz a reason" });
      const AWAY = "DLD-0015", GONE = "DLD-0016", ALL = [RICH, BARE, AWAY, GONE];
      put(AWAY, "parked"); put(GONE, "deleted");
      if (!mock.CONTACTS.some((x) => x.client_id === RICH && x.can_remove)) mock.handle({ action: "contact_add", id: RICH, on: "2026-12-01", channel: "call", by: "me", token: rep });
      const ed = await open(browser, phone, false, "rep"), seen = {};
      for (const id of ALL) { await go(ed.page, id); for (const [s, n] of Object.entries(await changes(ed.page))) seen[s] = (seen[s] || 0) + n; }
      await go(ed.page, BARE); await cardTab(ed.page, "history"); await tap(ed.page, "#drawer .add-note"); await ed.page.waitForSelector("#note-text");
      seen[CHANGES.history[0]] = await has(ed.page, "#drawer " + CHANGES.history[0]) || await has(ed.page, "#drawer .sheet button");      // a phone's note opens in its panel
      await ed.ctx.close();
      for (const s of Object.values(CHANGES).flat()) check(P + "an editor has what the viewer must not: " + s, seen[s] > 0, JSON.stringify(seen));

      const { ctx, page, calls, errors } = await open(browser, phone, false, "viewer");
      for (const id of ALL) {
        await go(page, id);
        const c = await changes(page);
        check(P + id + ": no button that changes anything, on any tab or in the full record", !Object.keys(c).length, JSON.stringify(c));
        await cardTab(page, "cleanup");
        if (id !== GONE) check(P + id + ": the page says why", /can view client records but not change them/.test(await page.textContent("#drawer .readonly-note")));
        if (id === AWAY || id === GONE) check(P + id + ": what became of the record is told, with the reason", new RegExp((id === GONE ? "Deleted" : "Set aside") + " by .*Zz a reason").test(await page.textContent("#drawer .review .banner")));
      }
      put(AWAY, "open"); put(GONE, "open");
      await go(page, RICH); await cardTab(page, "cleanup");
      check(P + "the chat to confirm and the missed request can still be read", (await has(page, "#drawer .tg-sugg .dup-card")) === 1 && (await cardTab(page, "purchases"), await has(page, "#drawer [data-missed]")) === 1);
      if (phone) {
        await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.popping);
        await page.evaluate(() => openNav()); await page.waitForSelector("#nav .nav-row");
        const rows = await page.$$eval("#nav .nav-row", (ns) => ns.map((n) => n.textContent));
        check(P + "the phone's menu has no Add and no Download", !rows.some((t) => /Add a client|Download/.test(t)), rows.join("|"));
      }
      check(P + "nothing was written", !calls.some((c) => !["reference", "clients", "client", "stats", "facets", "cockpit", "insights"].includes(c.action)), calls.map((c) => c.action).join());
      check(P + "no console errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });

    await run("rights: Edit, Merge, Set aside, Delete" + at, async () => {
      const P = "rights, may edit" + at + ", Details: ";
      const { ctx, page, calls, errors } = await open(browser, phone, false, "rep");
      await go(page, "DLD-0009"); await cardTab(page, "cleanup");
      check(P + "one Edit or Add for each of the four fields, Merge, Set aside or Delete", (await has(page, "#drawer button[data-field]")) === 4 && (await has(page, "#drawer .dups button")) === 1
        && (await has(page, '#drawer .review [data-act="set-aside"], #drawer .review [data-act="delete"]')) === 1);
      await tap(page, '#drawer button[data-field="name"]'); await page.fill("#fe-other", "Zz Right One" + at); await page.check('input[name="fe-basis"][value="client"]'); await page.click(SAVE); await done(page);
      check(P + "Edit saves the name", (last(calls, "resolve_field") || {}).value === "Zz Right One" + at && (await page.textContent("#drawer-title")) === "Zz Right One" + at);
      await tap(page, '#drawer .review [data-act="set-aside"], #drawer .review [data-act="delete"]'); await page.fill("#state-reason", "Zz a reason"); await page.click(SAVE); await done(page);
      const put = last(calls, "set_state");
      check(P + "Set aside or Delete sends it with its reason", !!put && ["parked", "deleted"].includes(put.state) && put.reason === "Zz a reason", JSON.stringify(put));
      await tap(page, "#drawer .review .actions button"); await page.waitForFunction(() => !S.busy && S.card.client.record_state === "open");
      check(P + "Restore brings it back", last(calls, "set_state").state === "open");
      // a record without purchases is deleted, and then offers Restore alone
      await go(page, BARE); await cardTab(page, "cleanup");
      check(P + "no purchases: Delete, not Set aside", (await has(page, '#drawer [data-act="delete"]')) === 1 && !(await has(page, '#drawer [data-act="set-aside"]')));
      await tap(page, '#drawer [data-act="delete"]'); await page.fill("#state-reason", "Zz test entry"); await page.click(SAVE); await done(page);
      check(P + "Delete deletes", last(calls, "set_state").state === "deleted" && last(calls, "set_state").id === BARE);
      const c = await changes(page); delete c[".log-contact"];
      check(P + "a deleted record: Restore and a note, nothing else to change", c[".review .actions button"] === 1 && Object.keys(c).every((k) => [".review .actions button", RESTORE, ".add-note"].includes(k)), JSON.stringify(c));
      await cardTab(page, "cleanup"); await tap(page, "#drawer .review .actions button"); await page.waitForFunction(() => !S.busy && S.card.client.record_state === "open");
      // merge
      const [keep, drop] = phone ? ["DLD-0010", "DLD-0011"] : ["DLD-0012", "DLD-0013"];
      await go(page, drop); await cardTab(page, "cleanup"); await tap(page, "#drawer .dups button"); await page.fill("#lookup-ref", keep); await page.click(SAVE); await page.waitForSelector("#drawer form.merge");
      await page.check('input[name="merge-keep"][value="other"]'); await page.click(SAVE); await yes(page); await page.waitForFunction((k) => S.cardId === k && !S.busy && !S.popping, keep);
      const m = last(calls, "merge");
      check(P + "Merge joins the two records", m.keep === keep && m.drop === drop, JSON.stringify(m));
      await go(page, drop);
      const left = await changes(page);
      check(P + "a merged record: nothing to change", !Object.keys(left).length, JSON.stringify(left));
      check(P + "no console errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });

    await run("rights: owner, contact, Telegram, missed" + at, async () => {
      const P = "rights, may edit" + at + ", ";
      chat();
      const { ctx, page, calls, errors } = await open(browser, phone, false, "rep");
      await go(page, "DLD-0014"); await more(page);
      check(P + "the full record: Change owner and Edit of the contact preferences", (await has(page, "#ov-more .inline-btn")) === 1 && (await has(page, "#ov-more .contact-sec .aside-btn")) === 1);
      await tap(page, "#ov-more .inline-btn"); await page.waitForSelector("#owner-new");
      const to = await page.$eval("#owner-new", (s) => [...s.options].map((o) => o.value).filter((v) => v && v !== S.card.client.client_owner).pop());
      await page.selectOption("#owner-new", to); await page.click(SAVE); await done(page);
      check(P + "Change owner sends the new one, and it is on the page", last(calls, "assign_owner").owner === to && (await page.evaluate(() => S.card.client.client_owner)) === to);
      await more(page); await tap(page, "#ov-more .contact-sec .aside-btn"); await page.fill("#contact-note", P + "Zz evenings"); await page.click(SAVE); await done(page);
      check(P + "the contact preferences are sent", last(calls, "set_contact").contact_note === P + "Zz evenings");
      await go(page, RICH); await cardTab(page, "cleanup");
      check(P + "a chat to confirm: link it, or not this client", (await has(page, '#drawer [data-act="tg-link"]')) === 1 && (await has(page, '#drawer [data-act="tg-reject"]')) === 1);
      await tap(page, '#drawer [data-act="tg-reject"]'); await page.waitForFunction(() => !S.busy);
      check(P + "Not this client is sent", (last(calls, "telegram_reject") || {}).chat === 801);
      await tap(page, '#drawer [data-act="tg-link"]'); await yes(page); await page.waitForFunction(() => !S.busy);
      check(P + "Link is sent after its question", (last(calls, "telegram_link") || {}).chat === 801 && !(await has(page, '#drawer [data-act="tg-link"]')));
      await cardTab(page, "purchases");
      const b = await page.$$eval("#drawer [data-missed] button", (ns) => ns.map((n) => n.dataset.status));
      check(P + "a missed request: Followed up and Close", b.join() === "followed_up,closed", b.join());
      for (const s of b) { await tap(page, `#drawer [data-missed] button[data-status="${s}"]`); await page.waitForFunction(() => !S.busy); check(P + "missed request, " + s + ": sent", last(calls, "missed_status").status === s && last(calls, "missed_status").missed === 901); }
      check(P + "no console errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });

    await run("rights: the birthday list" + at, async () => {
      for (const [who, may] of [["demo", true], ["rep", false], ["viewer", false]]) {
        const P = "rights, " + who + at + ", ";
        const { ctx, page, calls, errors } = await open(browser, phone, false, who);
        await page.evaluate(() => setView("insights")); await page.waitForSelector("#ins-birthdays", { state: "attached" });
        const n = await has(page, '[data-act="export-birthdays"]');
        check(P + "birthdays: the block is there, the month's download " + (may ? "too" : "is not"), n === (may ? 1 : 0) && (await has(page, "#bd-month")) === n, n);
        if (may) {
          const month = await page.$eval("#bd-month", (s) => [...s.options].find((o) => /\b[1-9]/.test(o.textContent.split("·")[1])).value);
          await page.selectOption("#bd-month", month);
          await tap(page, '[data-act="export-birthdays"]'); await page.waitForSelector("#expwrap .expbox");
          const got = await grabDownload(page, () => page.click("#expwrap button[type=submit]"));
          const sent = last(calls, "export");
          check(P + "birthdays: the month chosen is asked for and saved as a workbook", sent && String(sent.birth_month) === month && sent.do_not_contact === "exclude" && /^Delardi_birthdays_.*\.xlsx$/.test(got.name) && partsOf(got.file).includes("xl/workbook.xml"), JSON.stringify([sent, got.name]));
        } else {
          await page.evaluate(() => openExport({ kind: "birthdays", params: { birth_month: 1 }, title: "Zz", name: "zz", count: 1 }));
          check(P + "birthdays: the dialog does not open without the right", !(await page.$("#expwrap")) && !last(calls, "export"));
        }
        await page.evaluate(() => setView("clients")); await settled(page);
        if (phone) {
          await page.evaluate(() => openNav()); await page.waitForSelector("#nav .nav-row");
          const rows = (await page.$$eval("#nav .nav-row", (ns) => ns.map((x) => x.textContent))).join("|");
          check(P + "the phone's menu: Add for who may edit, Download for who may download", /Add a client/.test(rows) === (who !== "viewer") && /Download/.test(rows) === may, rows);
        }
        check(P + "birthdays: no console errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      }
    });
  }

  // the Catalogue link on a purchase line: the shared sign-in's tools map, as the kit's menu greys a tool
  await run("rights: the Catalogue link", async () => {
    for (const [catalogue, phone] of [[true, false], [false, false], [true, true], [false, true]]) {
      const P = "rights, " + (catalogue ? "with" : "without") + " the Catalogue" + (phone ? " 390: " : " 1280: ");
      const tools = { crm: true, crm_edit: true, registry: true, catalogue }, exp = new Date(Date.now() + 8 * 3600e3).toISOString();
      const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, locale: "en-GB" });
      const page = await ctx.newPage();
      await ctx.addInitScript(([t, tl, e]) => { localStorage.setItem("delardi_session", JSON.stringify({ token: t, name: "Zz Rep A.", expires_at: e, tools: tl })); }, ["m".repeat(64), tools, exp]);
      await ctx.route(/.*/, (r) => r.abort());
      await ctx.route("**/catalogue/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>catalogue</title>" }));
      await ctx.route(PAGE_URL + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: BUILT }));
      await ctx.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
        const req = route.request(), H = { "Access-Control-Allow-Origin": "*" };
        if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: H, body: "ok" });
        const [status, data] = req.url().endsWith("/hub-api") ? [200, { ok: true, allowed: true, name: "Zz Rep A.", expires_at: exp, tools }] : mock.handle(JSON.parse(req.postData() || "{}"));
        return route.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(data) });
      });
      await page.goto(PAGE_URL + "?season=off"); await settled(page);
      await go(page, "DLD-0001"); await cardTab(page, "purchases");
      const links = await page.$$eval("#drawer .lines .cat-link", (ns) => ns.map((n) => n.getAttribute("href")));
      check(P + "the lines are there, the link " + (catalogue ? "on those in the Catalogue" : "is not"), (await has(page, "#drawer .lines li")) === 3 && links.length === (catalogue ? 2 : 0) && (await has(page, '#drawer a[href*="catalogue"]')) === links.length, links.join("|"));
      if (catalogue) {
        await page.click("#drawer .lines .cat-link"); await page.waitForURL(/\/catalogue\/#\/model\//);
        check(P + "it opens the model", page.url().endsWith(links[0].replace("..", "")), page.url());
      }
      await ctx.close();
    }
  });
};
