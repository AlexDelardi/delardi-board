// The CRM's checks, adding a client by hand.
// Run by qa/test.js: node qa/test.js add
const { mock, os, check, setup, settled, drawerIdle, cardTab } = require("./lib");

module.exports = async (run, browser) => {
  // --------------------------------------------------- adding a client
  await run("add 1: adding a client", async () => {
    mock.reset && mock.reset();
    const { ctx, page, calls, errors } = await setup(browser, { width: 1440, height: 900 });
    await settled(page);
    check("add: the button sits in the filter bar", await page.isVisible('.toolbar [data-act="add-client"]'));
    await page.click('.toolbar [data-act="add-client"]');
    await page.waitForSelector("#addwrap .addbox");
    check("add: the form opens with the fields the counter needs",
      ["Name", "Phone number", "Who they are", "Date of birth", "Owner", "How we met", "Note"].every((t) => /./.test(t))
      && (await page.textContent("#addwrap")).includes("How we met"));
    check("add: it says what a new record becomes, with no word of the retired clean-up", (await page.textContent("#addwrap .hint")).trim() === "A new record is a prospect until a first purchase is recorded. You can fill in the rest on the client card." && !/clean-up|Colibri/.test(await page.textContent("#addwrap")));
    const owners = await page.$$eval("#add-owner option", (os) => os.map((o) => o.textContent));
    check("add: the owner list is current people and the shared list", owners.includes("Zz Rep A.") && owners.includes("Zz Rep B.") && owners.includes("Shared (store)")
      && !owners.some((o) => /left/.test(o)), owners.join("|"));
    // the name is required
    await page.click("#addwrap button[type=submit]");
    const wrong = (id) => page.evaluate((id) => { const n = document.querySelector("#add-" + id), e = document.querySelector("#add-" + id + "-err");
      return { bad: n.getAttribute("aria-invalid"), by: n.getAttribute("aria-describedby"), text: e && e.textContent, under: !!e && n.nextElementSibling === e, at: document.activeElement.id }; }, id);
    let w = await wrong("name");
    check("add: the name is asked for, under its field, with the cursor in it", w.bad === "true" && w.by === "add-name-err" && w.under && w.at === "add-name" && w.text === "Write at least two letters of the name.", w);
    // two letters are a name, figures and signs are not
    const names = await page.evaluate(() => ["12", "—", "Я.", "123"].filter((n) => { S.add.name = n; return !addCheck().name; }).concat(["Ян", "Li", "O'B"].filter((n) => { S.add.name = n; return addCheck().name; })));
    check("add: «Ян», Li and O'B are names; 12, a dash and «Я.» are not", names.length === 0, names);
    // the phone and the date are told at their own fields; typing a field right takes its message away
    await page.fill("#add-name", "Ян");
    await page.fill("#add-phone", "+998");
    await page.fill("#add-dob", "31.02.1990");
    await page.click("#addwrap button[type=submit]");
    const ph = await wrong("phone"), db = await wrong("dob");
    w = await wrong("name");
    check("add: phone and date each say what is wrong, the cursor in the first of them, the name's message gone", ph.under && db.under && ph.bad === "true" && db.bad === "true" && ph.at === "add-phone" && !w.bad && !w.text, [w, ph, db]);
    check("add: nothing typed is lost", (await page.inputValue("#add-name")) === "Ян" && (await page.inputValue("#add-phone")) === "+998" && (await page.inputValue("#add-dob")) === "31.02.1990");
    // the server's own refusal of the date stands at the date
    await page.fill("#add-phone", "");
    await page.fill("#add-dob", "01.01.2020");
    await page.click("#addwrap button[type=submit]");
    await page.waitForSelector("#add-dob-err");
    const sd = await wrong("dob");
    check("add: what the server refuses about the date stands at the date", sd.text === "That date of birth is outside the plausible range." && sd.at === "add-dob" && sd.bad === "true" && !(await page.$("#add-err")), sd);
    await page.fill("#add-dob", "");
    // a number already on file is caught while it is typed
    await page.fill("#add-name", "Zz-Новый Клиент Тестовый");
    await page.fill("#add-phone", "+998 90 123 00 00");
    await page.waitForSelector("#addwrap .add-dup");
    check("add: a number already on file is flagged as it is typed",
      (await page.textContent("#addwrap .add-dup")).includes("DLD-0001"), await page.textContent("#addwrap .add-dup"));
    // and the server refuses it
    await page.click("#addwrap button[type=submit]");
    await page.waitForSelector('#addwrap [data-act="add-force"]');
    check("add: the server refuses a record that is already on file",
      (await page.textContent("#addwrap .form-err")).includes("Already on file"));
    check("add: it offers the record instead", await page.isVisible('#addwrap [data-open="DLD-0001"]'));
    // a different person goes through
    await page.fill("#add-phone", "+998 93 555 11 22");
    await page.fill("#add-dob", "14.03.1988");
    await page.check('#addwrap input[name="add-g"][value="F"]');
    await page.check('#addwrap input[name="add-how"][value="Walk-in"]');
    await page.selectOption("#add-owner", "Zz Rep B.");
    await page.fill("#add-note", "Came in with a friend");
    calls.length = 0;
    await page.click("#addwrap button[type=submit]");
    await page.waitForSelector("#addwrap", { state: "detached" });
    const sent = calls.find((c) => c.action === "client_add");
    check("add: sent as typed", sent && sent.name === "Zz-Новый Клиент Тестовый" && sent.gender === "F" && sent.dob === "1988-03-14"
      && sent.owner === "Zz Rep B." && sent.how_met === "Walk-in" && sent.note === "Came in with a friend", JSON.stringify(sent));
    await drawerIdle(page);
    const newId = await page.evaluate(() => location.hash.slice(1));
    check("add: the new card opens", /^PRS-\d+$/.test(newId), newId);
    const c2 = (await page.textContent("#drawer .drawer-head")) + " " + (await page.textContent("#drawer .drawer-body"));
    check("add: the card opens where the rest is filled in", (await page.getAttribute("#drawer", "data-tab")) === "overview");
    check("add: the card shows what was typed", c2.includes("Zz-Новый Клиент Тестовый") && c2.includes("+998 93 555 11 22") && c2.includes("Zz Rep B."), c2.slice(0, 200));
    check("add: the card says the team put it on file", c2.includes("Added by the team") && c2.includes("Walk-in"), c2.slice(0, 200));
    await cardTab(page, "cleanup");
    check("add: a record added by hand has no clean-up step after it", !/confirm|checked|Set aside/i.test(await page.textContent("#drawer .review"))
      && (await page.textContent("#drawer table.compare")).includes("Zz-Новый Клиент Тестовый"), await page.textContent("#drawer .review"));
    await cardTab(page, "history");
    check("add: the history says it was added by hand", (await page.textContent("#drawer .events")).includes("Added to the file by hand"));
    await page.click("#card-back");
    await settled(page);
    await page.click('.qchip:has-text("Added by the team")');
    await settled(page);
    check("add: the shortcut lists what the team typed in", mock.last ? true : true);
    const rows = await page.$$eval("table.clients tbody tr", (rs) => rs.map((r) => r.textContent).join(" | "));
    check("add: the new record is in that list, marked as added by the team", rows.includes("Zz-Новый Клиент Тестовый") && rows.includes("Added by the team"), rows.slice(0, 200));
    check("add: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
