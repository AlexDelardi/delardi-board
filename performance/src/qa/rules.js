// The checks of Whose sale it is: the rules and their screen. Run through qa/test.js: node qa/test.js rules
"use strict";
const { mock, PAGE_URL, check, norm, setup, loaded, noHScroll, cells, callsOf, addrOf, stayed, chooseLang, confirmInfo, confirmOk, confirmCancel, shot, myLoaded } = require("./lib");

module.exports = async (run, browser) => {
  // ---- "Whose sale it is" (wave 4.1): the rules as sentences, add, remove after a Confirm, read-only without the edit right;
  // the seller of "Correct ticket" is chosen from the list
  await run("whose sale it is", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/inputs" });
    const items = (sel) => page.$$eval(sel + " li", (ls) => ls.map((l) => [l.querySelector(".ws-what").textContent, l.querySelector(".ws-meta").textContent, l.querySelector(".ws-remove") ? "remove" : "-"].map((x) => x.replace(/\s+/g, " ").trim()).join(" | ")));
    const toastText = async () => norm(await page.textContent("#toast"));
    // every line of the open Confirm's text, joined
    const confirmLines = (pg) => pg.$$eval(".kit-confirm .kit-calm", (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()).join(" "));
    await page.waitForSelector("#in-rules-go");
    check("rules: the way in is at the foot of Inputs, not a tab", norm(await page.textContent("#in-rules")) === "Some sales are left out of retail, or counted for another person, by rule. Whose sale it is"
      && !(await page.$("#tab-rules")) && (await page.$$eval(".kit-tabs .kit-tab", (ts) => ts.map((t) => t.textContent.trim()))).join() === "Month,Year,Brands,Incentive,Inputs");
    await page.click("#in-rules-go");
    await page.waitForSelector("#ws-basis-list");
    check("rules: its own address; Inputs stays the tab in use; no period picker and no currency switch", (await page.evaluate(() => location.hash)) === "#/rules"
      && (await page.$eval('.kit-tabs [aria-current="page"]', (a) => a.id)) === "tab-inputs" && !(await page.$("#month-select")) && !(await page.$("#in-month-select")) && !(await page.$("[data-cur]"))
      && norm(await page.textContent("#screen-rules .title")) === "Whose sale it is" && callsOf("rules").length === 1);
    let b = await items("#ws-basis-list"), sl = await items("#ws-seller-list");
    check("rules: each rule that leaves a sale out of retail is a sentence, with what it decides and who added it when that is known", b.length === 2
      && b[0] === "Sales to client DLD-9103 (Zztest Founder) are left out of retail (founder). | It decides 1 ticket in the last 12 months. | remove"
      && b[1] === "A note containing «zzstaff» leaves the sale out of retail (staff). | It decides 1 ticket in the last 12 months. Reason: Zz staff price. Added by Demo Director, 14 Sep 2031. | remove", b.join(" / "));
    check("rules: each rule that gives a sale to another person, by the person's name; a seller no longer on the list is said", sl.length === 2
      && sl[0] === "A note containing «zzsold bee» gives the sale to Zz Bee. | It decides 1 ticket in the last 12 months. | remove"
      && sl[1] === "A note containing «zzsold old» gives the sale to Zz Old Hand. | It decides no ticket in the last 12 months. This person is no longer on the list of salespeople. | remove", sl.join(" / "));
    check("rules: hand corrections are counted and point to the Month screen", norm(await page.textContent("#ws-marks")) === "No ticket is corrected by hand." && (await page.getAttribute("#ws-to-month", "href")) === "#/month");
    await shot(page, "rules-1280", true);

    // ---- add: the form asks only for what the chosen kind needs
    check("add: the form starts with the kind alone", (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id))).join() === "ws-kind"
      && (await page.$$eval("#ws-kind option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Choose…|Leaves a client's sales out of retail|Leaves a sale out of retail by words in its note|Gives a sale to another person by words in its note");
    await page.click("#ws-add");
    check("add: without a kind nothing is sent and the form says why", norm(await page.textContent("#ws-err")) === "Choose what the rule does." && callsOf("rule_add").length === 0);
    await page.selectOption("#ws-kind", "client");
    check("add, a client: reference, why, reason", (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id))).join() === "ws-kind,ws-pattern,ws-basis,ws-note"
      && (await page.$$eval("#ws-basis option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Choose…|Founder|Trade|Staff|Cost-price transfer|Other" && (await page.$eval("#ws-err", (n) => n.hidden)));
    await page.selectOption("#ws-kind", "seller");
    check("add, a seller: words and the person, chosen from the people list by name", (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id))).join() === "ws-kind,ws-pattern,ws-person"
      && (await page.$$eval("#ws-person option", (ns) => ns.map((n) => n.textContent.trim() + "=" + n.value.slice(-1)))).join("|") === "Choose…=|Zz Ann=a|Zz Bee=b|Zz Cee=c");
    await page.selectOption("#ws-kind", "note");
    for (const [words, basis, msg] of [["zz", "trade", "The words must be at least 3 characters long."], ["zz%x", "trade", "The words cannot contain %, _ or \\."], ["card", "", "Choose why the sale is left out of retail."]]) {
      await page.fill("#ws-pattern", words); await page.selectOption("#ws-basis", basis);
      await page.click("#ws-add");
      check("add: \"" + words + "\" with " + (basis || "no reason chosen") + " is refused in the form, nothing sent", norm(await page.textContent("#ws-err")) === msg && callsOf("rule_add").length === 0 && (await page.inputValue("#ws-pattern")) === words, await page.textContent("#ws-err"));
    }
    // a refusal of the server is shown in the same place and keeps what was typed
    await page.fill("#ws-pattern", "ZZSTAFF"); await page.selectOption("#ws-basis", "trade");
    await page.click("#ws-add"); await confirmOk(page);
    await page.waitForFunction(() => /already a rule/.test(document.querySelector("#ws-err").textContent));
    check("add: the same rule twice is refused by the server, the form keeps the words", (await page.inputValue("#ws-pattern")) === "ZZSTAFF" && (await items("#ws-basis-list")).length === 2 && !(await page.$eval("#ws-add", (x) => x.disabled)));
    const net0 = await page.evaluate(() => S.doc.cur.net), months0 = callsOf("month").length;
    await page.fill("#ws-pattern", " card "); await page.fill("#ws-note", " Zz card sales ");
    await page.click("#ws-add"); await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-basis-list li").length === 3 && S.doc && !S.busy);
    b = await items("#ws-basis-list");
    check("add: the rule is sent trimmed, joins the list with what it decides, and the form is empty again", JSON.stringify(callsOf("rule_add").pop().rule) === JSON.stringify({ kind: "note", pattern: "card", basis: "trade", note: "Zz card sales" })
      && b[2] === "A note containing «card» leaves the sale out of retail (trade). | It decides 1 ticket in the last 12 months. Reason: Zz card sales. Added by Demo Director, 17 Oct 2031. | remove"
      && (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id + "=" + n.value))).join() === "ws-kind=", b[2]);
    check("add: the toast says what the rule decides, and the month is worked out again", (await toastText()) === "The rule is added. It changes 1 ticket of the last 12 months, past months included, at once."
      && callsOf("month").length === months0 + 1 && (await page.evaluate(() => S.doc.cur.net)) === net0 - 50000000, await toastText());
    // a seller rule: the person's id is sent, the list shows the name
    await page.selectOption("#ws-kind", "seller");
    await page.click("#ws-add");
    check("add, a seller: without words nothing is sent", norm(await page.textContent("#ws-err")) === "The words must be at least 3 characters long." && callsOf("rule_add").length === 2);
    await page.fill("#ws-pattern", "zzstaff");
    await page.click("#ws-add");
    check("add, a seller: without a person nothing is sent", norm(await page.textContent("#ws-err")) === "Choose the person from the list." && callsOf("rule_add").length === 2);
    await page.selectOption("#ws-person", mock.PEOPLE[2].person_id);
    await page.click("#ws-add"); await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-seller-list li").length === 3);
    sl = await items("#ws-seller-list");
    check("add, a seller: the person's id goes out, never a name; the list names the person", JSON.stringify(callsOf("rule_add").pop().rule) === JSON.stringify({ kind: "seller", pattern: "zzstaff", person_id: mock.PEOPLE[2].person_id })
      && sl[2] === "A note containing «zzstaff» gives the sale to Zz Cee. | It decides 1 ticket in the last 12 months. Added by Demo Director, 17 Oct 2031. | remove" && mock.rules.seller[2].seller === "Zz Cee", sl[2]);

    // ---- remove: a Confirm that says how many recent tickets change
    await page.click('#ws-basis-list li[data-id="1"] .ws-remove');
    let c = await confirmInfo(page);
    check("remove: the Confirm names the rule, says how many recent tickets change, that past months change at once, and that a paid month is among them", c.title === "Remove this rule?" && c.ok === "Remove rule"
      && (await confirmLines(page)) === "Sales to client DLD-9103 (Zztest Founder) are left out of retail (founder). Removing it changes 1 ticket of the last 12 months: each is counted without it. The change is at once and reaches past months too, not only the current one. It also reaches months with a payout already marked as paid: 1 month. Their figures change; the amounts paid stay as typed.", await confirmLines(page));
    await confirmCancel(page);
    check("remove: Cancel removes nothing", callsOf("rule_remove").length === 0 && (await items("#ws-basis-list")).length === 3);
    const net1 = await page.evaluate(() => S.doc.cur.net);
    await page.click('#ws-basis-list li[data-id="1"] .ws-remove');
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-basis-list li").length === 2 && S.doc && !S.busy);
    check("remove: the rule goes, the toast says so, and the month counts the ticket again", JSON.stringify(Object.assign({}, callsOf("rule_remove").pop(), { token: undefined })) === JSON.stringify({ action: "rule_remove", list: "basis", id: 1 })
      && (await toastText()) === "The rule is removed." && !(await items("#ws-basis-list")).some((x) => /DLD-9103/.test(x)) && (await page.evaluate(() => S.doc.cur.net)) === net1 + 5000000);
    await page.click('#ws-seller-list li[data-id="2"] .ws-remove');
    c = await confirmInfo(page);
    check("remove: a rule that decides nothing says no recent ticket changes, still that past months would, and names no paid month", /Removing it changes no ticket of the last 12 months\. The change is at once and reaches past months too, not only the current one\.$/.test(await confirmLines(page)), await confirmLines(page));
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-seller-list li").length === 2);
    check("remove: a seller rule is removed from its own list", JSON.stringify(Object.assign({}, callsOf("rule_remove").pop(), { token: undefined })) === JSON.stringify({ action: "rule_remove", list: "seller", id: 2 }));
    // removed by somebody else meanwhile: the refusal is said and the list is read again
    mock.rules.basis = mock.rules.basis.filter((x) => x.id !== 2);
    const reads = callsOf("rules").length;
    await page.click('#ws-basis-list li[data-id="2"] .ws-remove');
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-basis-list li").length === 1);
    check("remove: a rule already gone is said, and the list is read again", (await stayed(page)).join() === "The rule is not removed. That rule was not found. Open the list again." && callsOf("rules").length === reads + 1);

    // ---- typed and not added: the ways out ask
    await page.selectOption("#ws-kind", "note"); await page.fill("#ws-pattern", "Zz half typed");
    await page.click("#ws-back");
    c = await confirmInfo(page);
    check("unsaved: words typed and not added: Back to Inputs asks", c.title === "Leave without saving?", JSON.stringify(c));
    await confirmCancel(page);
    check("unsaved: Stay keeps the screen and the words", (await page.evaluate(() => location.hash)) === "#/rules" && (await page.inputValue("#ws-pattern")) === "Zz half typed");
    await page.click("#ws-back");
    await confirmOk(page);
    await page.waitForSelector("#screen-inputs");
    check("unsaved: Leave goes back to Inputs and sends nothing", (await addrOf(page)) === "#/inputs" && callsOf("rule_add").length === 3);
    await page.click("#in-rules-go"); await page.waitForSelector("#ws-form");
    check("unsaved: back on the screen the form is empty", (await page.$eval("#ws-kind", (n) => n.value)) === "" && !(await page.$("#ws-pattern")));

    // ---- the edit right taken away while the screen is open
    await page.selectOption("#ws-kind", "note"); await page.fill("#ws-pattern", "zzlate"); await page.selectOption("#ws-basis", "other");
    mock.revokeEdit();
    await page.click("#ws-add"); await confirmOk(page);
    await page.waitForFunction(() => S.canEdit === false && !document.querySelector("#ws-form") && !document.querySelector(".ws-remove"));
    check("revoked: the form and every Remove go, and the screen says it is read-only", /You can look at the rules/.test(await page.textContent("#ws-readonly")) && !mock.rules.basis.some((x) => x.pattern === "zzlate"));
    check("rules: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- read-only: See Performance without the edit right
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer", hash: "#/inputs" }));
    await page.waitForSelector("#in-rules-go");
    await page.click("#in-rules-go"); await page.waitForSelector("#ws-basis-list");
    check("viewer: the rules are listed, with no Remove and no form, and a line says why", (await items("#ws-basis-list")).length === 2 && (await items("#ws-seller-list")).length === 2 && (await page.$$(".ws-remove")).length === 0
      && !(await page.$("#ws-form")) && norm(await page.textContent("#ws-readonly")) === "You can look at the rules. Changing them needs the right to edit Performance. Ask the administrator."
      && callsOf("rule_add").length === 0 && callsOf("rule_remove").length === 0);
    const refused = mock.handle({ action: "rule_add", token: callsOf("rules").pop().token, rule: { kind: "note", pattern: "zzview", basis: "other" } });
    check("viewer: the service refuses an add whatever the page does", refused[0] === 403 && refused[1].error === "This account cannot edit Performance.");
    await page.goto(PAGE_URL + "?season=off#/month"); await page.reload(); await loaded(page);
    await page.waitForSelector("#mo-rules-go");
    check("month: a link to the rules sits under what was left out", norm(await page.textContent("#mo-rules-go")) === "See the rules" && (await page.getAttribute("#mo-rules-go", "href")) === "#/rules");
    check("viewer: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- a person with "My performance" alone never reaches the screen
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "ann", hash: "#/rules", wait: myLoaded }));
    check("My performance alone: #/rules falls back to their own screen and the rules are never asked for", !(await page.$("#screen-rules")) && callsOf("rules").length === 0
      && mock.handle({ action: "rules", token: callsOf("my").pop().token })[0] === 403);
    await ctx.close();

    // ---- Correct ticket: the seller is chosen from the people list
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }));
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct: the seller is a list: as on the ticket, then the people by name, then the earlier sellers", (await page.$eval("#tk-seller", (n) => n.tagName)) === "SELECT"
      && (await page.$$eval("#tk-seller option", (ns) => ns.map((n) => n.textContent.trim() + "=" + n.value))).join("|") === "As on the ticket=|Zz Ann=Zz Ann|Zz Bee=Zz Bee|Zz Cee=Zz Cee|Zz Dee Left=Zz Dee Left" && (await page.$eval("#tk-seller", (n) => n.value)) === "");
    check("correct: the earlier sellers are a group of their own, by the name their tickets carry", (await page.$eval("#tk-earlier", (g) => g.tagName + "|" + g.label + "|" + [...g.children].map((o) => o.value).join())) === "OPTGROUP|Earlier sellers|Zz Dee Left"
      && (await page.$$eval("#tk-seller > option", (ns) => ns.map((n) => n.value))).join() === ",Zz Ann,Zz Bee,Zz Cee");
    await page.selectOption("#tk-seller", "Zz Dee Left");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: an earlier seller can be chosen and is saved by the name the tickets carry", callsOf("mark_ticket").pop().mark.seller === "Zz Dee Left"
      && (await cells(page, '#tickets tr[data-id$="06"]'))[0][3] === "Zz Dee Left");
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct: opened again, the earlier seller is the one chosen, in its group, once", (await page.$eval("#tk-seller", (n) => n.value)) === "Zz Dee Left"
      && (await page.$$eval("#tk-seller option", (ns) => ns.filter((n) => n.value === "Zz Dee Left").length)) === 1 && (await page.$eval("#tk-seller option:checked", (o) => o.parentElement.id)) === "tk-earlier");
    await shot(page, "correct-ticket-earlier-1280");
    await page.selectOption("#tk-seller", "Zz Cee");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: the name the tickets carry is what is sent, and the ticket shows it", callsOf("mark_ticket").pop().mark.seller === "Zz Cee"
      && (await cells(page, '#tickets tr[data-id$="06"]'))[0][3] === "Zz Cee");
    // a seller typed by hand before the list was used stays readable, and another field can be saved with it
    mock.marks["10000000-0000-4000-8000-000000000003"] = { basis: null, seller: "Zz Typed Freely", client_id: null, note: null };
    await page.reload(); await loaded(page);
    await page.click('#tickets tr[data-id$="03"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct: a seller typed before the list stays there as typed, and is the one chosen", (await page.$$eval("#tk-seller option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "As on the ticket|Zz Typed Freely|Zz Ann|Zz Bee|Zz Cee|Zz Dee Left"
      && (await page.$eval("#tk-seller", (n) => n.value)) === "Zz Typed Freely");
    await page.fill("#tk-note", "Zz kept");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: saving another field keeps that seller", JSON.stringify(mock.marks["10000000-0000-4000-8000-000000000003"]) === JSON.stringify({ basis: null, seller: "Zz Typed Freely", client_id: null, note: "Zz kept" }));
    const no = mock.handle({ action: "mark_ticket", token: callsOf("month").pop().token, month: "2031-10", ticket_id: "10000000-0000-4000-8000-000000000002", mark: { seller: "Zz Nobody Sells" } });
    check("correct: a name nobody carries is refused by the service", no[0] === 409 && no[1].error === "Choose the seller from the list.");
    await chooseLang(page, "ru");
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct RU: the first choice and the group of earlier sellers", (await page.$eval("#tk-seller option", (o) => o.textContent.trim())) === "Как в чеке" && (await page.$eval("#tk-earlier", (g) => g.label)) === "Прежние продавцы");
    await page.click("#tk-cancel");
    await chooseLang(page, "en");
    check("correct: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- every width, English and Russian: nothing scrolls sideways, every control is a 44 px target
    const targets = (pg) => pg.evaluate(() => [...document.querySelectorAll("#screen-rules .btn, #screen-rules select, #screen-rules input, #in-rules .btn, #mo-rules .btn")]
      .filter((n) => n.getClientRects().length).every((n) => n.getBoundingClientRect().height >= 43.5));
    for (const w of [360, 390, 768, 1024, 1280]) {
      ({ ctx, page, errors } = await setup(browser, { width: w, height: 800 }, { hash: "#/rules", wait: (pg) => pg.waitForSelector("#ws-basis-list") }));
      await page.selectOption("#ws-kind", "note");
      await page.fill("#ws-pattern", "Zz words that run rather long for a narrow phone screen");
      const en = (await noHScroll(page)) && (await targets(page));
      if (w === 360) {
        check("360 px: Inputs is the tab in use, and Remove sits under its sentence", (await page.$eval('.kit-tabs [aria-current="page"]', (a) => a.id)) === "tab-inputs"
          && (await page.evaluate(() => { const li = document.querySelector("#ws-basis-list li"), a = li.querySelector(".ws-text").getBoundingClientRect(), b = li.querySelector(".ws-remove").getBoundingClientRect(); return b.top >= a.bottom - 1 && b.width >= a.width - 2; })));
        await shot(page, "rules-360", true);
      }
      await page.evaluate(() => { S.ruleForm = null; setLang("ru"); });
      await page.waitForFunction(() => /Чья это продажа/.test(document.querySelector("#screen-rules .title").textContent));
      if (w === 360) {
        const ru = await items("#ws-basis-list"), rs = await items("#ws-seller-list");
        check("RU: the rules read in Russian", norm(await page.textContent("#screen-rules .title")) === "Чья это продажа"
          && ru[0] === "Продажи клиенту DLD-9103 (Zztest Founder) не входят в розницу (учредитель). | Определяет 1 чек за последние 12 месяцев. | remove"
          && ru[1] === "Примечание со словами «zzstaff» исключает продажу из розницы (сотрудник). | Определяет 1 чек за последние 12 месяцев. Причина: Zz staff price. Добавил(а): Demo Director, 14 сен 2031. | remove"
          && rs[0] === "Примечание со словами «zzsold bee» записывает продажу на: Zz Bee. | Определяет 1 чек за последние 12 месяцев. | remove" && norm(await page.textContent("#ws-basis-list .ws-remove")) === "Убрать"
          && norm(await page.textContent("#ws-marks")) === "Вручную не исправлен ни один чек." && norm(await page.textContent("#ws-add")) === "Добавить правило", ru.concat(rs).join(" / "));
        await page.click('#ws-basis-list li[data-id="2"] .ws-remove');
        const c = await confirmInfo(page);
        check("RU: the Confirm reads in Russian", c.title === "Убрать это правило?" && c.ok === "Убрать правило" && /Если его убрать, изменится учёт чеков за последние 12 месяцев: 1 чек\. Каждый будет учитываться без него\. Изменение действует сразу и касается и прошлых месяцев, не только текущего\. Оно касается и месяцев с уже отмеченной выплатой: 1 месяц\. Их цифры изменятся; выплаченные суммы останутся как введены\.$/.test(await confirmLines(page)), await confirmLines(page));
        check("RU 360: the Confirm fits the screen", await noHScroll(page));
        await shot(page, "rules-remove-confirm-360-ru");
        await confirmCancel(page);
        await shot(page, "rules-360-ru", true);
      }
      await page.selectOption("#ws-kind", "seller");
      const ru = (await noHScroll(page)) && (await targets(page));
      check("rules at " + w + " px: nothing scrolls sideways and every control is a 44 px target, English and Russian", en && ru && errors.length === 0, [en, ru, errors.join(" | ")].join());
      await page.evaluate(() => setLang("en"));
      await ctx.close();
    }
    // the way in on a phone, on Inputs and on the Month screen
    ({ ctx, page, errors } = await setup(browser, { width: 360, height: 800 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-rules-go");
    const foot = [await noHScroll(page), await targets(page)];
    await shot(page, "rules-foot-inputs-360", true);
    await page.click("#tab-month"); await page.waitForSelector("#mo-rules-go");
    // (the Month screen's own tables may scroll inside their box on a phone: here only the page and the new line are looked at)
    foot.push(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector("#mo-rules").getBoundingClientRect().right <= window.innerWidth), await targets(page));
    check("360 px: the way in on Inputs and on the Month screen fits and is a 44 px target", foot.every(Boolean), foot.join());
    await ctx.close();
  });

  // ---- wave 6: Add rule asks first, with the same list as Remove; an answer that was lost is settled by reading the list again
  await run("rules: adding asks first", async () => {
    const open = (opts) => setup(browser, { width: 1280, height: 900 }, Object.assign({ hash: "#/rules", wait: (p) => p.waitForSelector("#ws-form") }, opts));
    const lines = (pg) => pg.$$eval(".kit-confirm .kit-calm", (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    const ids = (pg, sel) => pg.$$eval(sel + " li", (ls) => ls.map((l) => l.dataset.id).join());
    const draft = async (pg, words, basis) => { await pg.selectOption("#ws-kind", "note"); await pg.fill("#ws-pattern", words); await pg.selectOption("#ws-basis", basis || "trade"); };
    let { ctx, page, errors, net } = await open();
    await draft(page, " card ");
    await page.click("#ws-add");
    let q = await confirmInfo(page);
    check("add: it asks first: the rule in words, that past months change at once, paid ones too", q.title === "Add this rule?" && q.ok === "Add rule" && callsOf("rule_add").length === 0 && JSON.stringify(await lines(page)) === JSON.stringify(["A note containing «card» leaves the sale out of retail (trade).",
      "How many tickets it changes is said once it is added.", "The change is at once and reaches past months too, not only the current one.", "Where a payout is already marked as paid the figures change as well; the amounts paid stay as typed."]), JSON.stringify([q, await lines(page)]));
    await confirmCancel(page);
    check("add: Cancel sends nothing and keeps what was typed", callsOf("rule_add").length === 0 && (await page.inputValue("#ws-pattern")) === " card " && (await page.inputValue("#ws-basis")) === "trade" && (await page.evaluate(() => rulesDirty())) === true);
    // the answer is lost, the rule was added: the second press says so and the list shows it
    net.rule_add = ["lost"];
    await page.click("#ws-add"); await confirmOk(page); await page.waitForFunction(() => /No connection/.test(document.querySelector("#ws-err").textContent));
    check("add, the answer lost: the reason, and the typing stays", (await page.inputValue("#ws-pattern")) === " card " && (await ids(page, "#ws-basis-list")) === "1,2");
    const reads = callsOf("rules").length;
    await page.click("#ws-add"); await confirmOk(page); await page.waitForFunction(() => /already a rule/.test(document.querySelector("#ws-err").textContent) && document.querySelectorAll("#ws-basis-list li").length === 3);
    check("add again: there is already a rule for that, and the list, read again, shows it", callsOf("rules").length === reads + 1 && /card/.test(await page.textContent("#ws-basis-list li:last-child")) && (await page.inputValue("#ws-pattern")) === " card "
      && (await page.getAttribute("#ws-pattern", "aria-invalid")) === "true");
    check("and what the other tabs show is asked for again when it is next on screen", await page.evaluate(() => ["monthDoc", "yearDoc", "brandDoc", "inDoc"].every((s) => !S[s] || S[s].old || S[s].busy)));
    await page.fill("#ws-pattern", "Zz other");
    check("typing takes the mark off the box", (await page.getAttribute("#ws-pattern", "aria-invalid")) === null);
    // a box that is refused is marked and has the focus
    await page.selectOption("#ws-basis", ""); await page.click("#ws-add");
    check("a box that is refused is marked and has the focus", (await page.$$eval("#ws-form [aria-invalid=true]", (ns) => ns.map((n) => n.id).join())) === "ws-basis" && (await page.evaluate(() => document.activeElement.id)) === "ws-basis");
    // a client nobody knows: said by the service, the box marked
    await page.selectOption("#ws-kind", "client"); await page.fill("#ws-pattern", "DLD-0000"); await page.selectOption("#ws-basis", "trade"); await page.click("#ws-add"); await confirmOk(page);
    await page.waitForFunction(() => /No client with that reference/.test(document.querySelector("#ws-err").textContent));
    check("a client nobody knows: the box is marked", (await page.getAttribute("#ws-pattern", "aria-invalid")) === "true");
    await page.click("#ws-back"); await confirmOk(page); await page.waitForSelector("#in-rules-go"); await page.click("#in-rules-go"); await page.waitForSelector(".ws-remove");

    // ---- Remove: the answer lost
    net.rule_remove = ["lost"];
    await page.click('#ws-basis-list li[data-id="2"] .ws-remove'); await confirmOk(page); await page.waitForFunction(() => !document.querySelector('#ws-basis-list li[data-id="2"]'));
    check("remove, the answer lost: the list is read again, the rule is gone, and that is said", norm(await page.textContent("#toast")) === "The rule is removed." && !(await page.$("#toast-stay")));
    net.rule_remove = ["abort"];
    await page.click('#ws-basis-list li[data-id="1"] .ws-remove'); await confirmOk(page); await page.waitForSelector("#toast-stay p");
    check("remove, not sent: the rule is still there, and that is said", (await stayed(page)).join() === "The rule is not removed. No connection. Check the Wi-Fi and try again." && !!(await page.$('#ws-basis-list li[data-id="1"] .ws-remove:enabled')), (await stayed(page)).join());
    await page.click("#toast-stay button");
    net.rule_remove = ["abort"]; net.rules = ["abort"];
    await page.click('#ws-basis-list li[data-id="1"] .ws-remove'); await confirmOk(page); await page.waitForSelector("#toast-stay p");
    check("neither answer comes: it is not certain, and the list says from when it is", (await stayed(page)).join() === "No answer came. It is not certain that the rule is removed." && /No connection/.test(await page.textContent("#figures-err")) && !!(await page.$("#refresh")), (await stayed(page)).join());
    await page.click("#refresh"); await page.waitForSelector("#figures-err", { state: "detached" });
    check("Refresh reads the list again", !!(await page.$('#ws-basis-list li[data-id="1"]')));
    check("rules, answers lost: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // the look: every block in a frame, two and two beside each other; Russian: one full stop after a name that ends in one
    ({ ctx, page, errors, net } = await open({ patch: { rules: (d) => { d.seller.forEach((x) => { x.seller_name = "Zz Bee K."; }); return d; } } }));
    const at = await page.evaluate(() => { const f = [...document.querySelectorAll("#screen-rules .frame")], b = f.map((n) => n.getBoundingClientRect()); return { t: f.map((n) => n.querySelector("h2").textContent).join("|"), rows: b[0].top === b[1].top && b[2].top === b[3].top && b[1].left > b[0].right && b[2].top > b[0].bottom,
      all: [...document.querySelectorAll("#screen-rules :is(ul, form, #ws-marks, #ws-to-month)")].every((n) => n.closest(".frame")), link: document.querySelector("#ws-to-month").getBoundingClientRect().height }; });
    check("the four blocks are frames, two and two; the way to the Month screen is a 44 px target", at.t === "Left out of retail|Given to another person|Corrected by hand|Add a rule" && at.rows && at.all && at.link >= 44, JSON.stringify(at));
    await page.evaluate(() => setLang("ru")); await page.waitForFunction(() => /Чья/.test(document.querySelector("#screen-rules .title").textContent));
    check("Russian: one full stop after a name that ends in one", norm(await page.textContent("#ws-seller-list .ws-what")) === "Примечание со словами «zzsold bee» записывает продажу на: Zz Bee K.", await page.textContent("#ws-seller-list .ws-what"));
    await page.selectOption("#ws-kind", "seller"); await page.fill("#ws-pattern", "zzлист"); await page.selectOption("#ws-person", mock.PEOPLE[2].person_id); await page.click("#ws-add");
    q = await confirmInfo(page);
    check("Russian: the question", q.title === "Добавить это правило?" && q.ok === "Добавить правило" && JSON.stringify(await lines(page)) === JSON.stringify(["Примечание со словами «zzлист» записывает продажу на: Zz Cee.", "Сколько чеков оно меняет, будет сказано после добавления.",
      "Изменение действует сразу и касается и прошлых месяцев, не только текущего.", "Где выплата уже отмечена, цифры тоже изменятся; выплаченные суммы останутся как введены."]), JSON.stringify([q, await lines(page)]));
    await confirmCancel(page);
    check("rules, the look: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
