// Notices: the kinds, their words in both languages, read and unread, the older ones, failures, the layout. (Run by qa/test.js.)
const { mock, no, check, setup, callsOf, toastText, stayText, go, shot, person } = require("./lib");

module.exports = async (run, browser) => {
  await run("notices", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#tab-notices");
    await page.waitForSelector("#notices");
    check("notices: reached from the tabs, with its own address", (await page.getAttribute("#tab-notices", "aria-current")) === "page" && (await page.evaluate(() => location.hash)) === "#/notices" && (await page.textContent(".screen .title")) === "Notices");
    const ids = await page.$$eval("#notices > li", (ls) => ls.map((l) => Number(l.dataset.id)));
    check("notices: newest first", JSON.stringify(ids) === JSON.stringify(mock.notices.map((n) => n.id)) && ids.length === 6, ids);
    const li = (id) => `#notices > li[data-id="${id}"]`;
    const nid = (kind) => mock.notices.find((n) => n.kind === kind).id;
    check("notices: a row has its time, kind in words, text, person and address", /1 Mar 2031/.test(await page.textContent(li(nid("new_device")))) && /New device/.test(await page.textContent(li(nid("new_device")))) && /Signed in on a new device: Safari on iPad \(#11\)\./.test(await page.textContent(li(nid("new_device")))) && /Zz Rita Rep/.test(await page.textContent(li(nid("new_device")))) && /198\.51\.100\.4/.test(await page.textContent(li(nid("new_device")))));
    check("notices: kinds read in words, an unknown one shows its raw key", /Administrator recovery/.test(await page.textContent(li(nid("admin_recovery")) + " .ntc-kind")) && /Sign-in paused \(one address\)/.test(await page.textContent(li(nid("signin_pause_address")) + " .ntc-kind")) && (await page.textContent(li(nid("future_kind_x")) + " .ntc-kind")) === "future_kind_x");
    const unread = mock.notices.filter((n) => !n.read).length;
    check("notices: unread rows are marked, read ones are not, and the count is shown", (await page.$$("#notices > li.is-unread")).length === unread && !(await page.$(li(nid("admin_recovery")) + ".is-unread")) && /4/.test(await page.textContent("#notices-unread")) , unread);
    check("notices: the markup in a notice is text", (await page.$$("#notices img, #notices b")).length === 0 && /<b>Pause<\/b> cleared <img src=x/.test(await page.textContent(li(nid("signin_pause_cleared")))) && !(await page.evaluate(() => window.__xss)));
    // opening one marks it read
    const r0 = callsOf("notices_read").length;
    await page.click(li(nid("new_device")) + " .person-open");
    await page.waitForFunction((i) => !document.querySelector('#notices > li[data-id="' + i + '"]').classList.contains("is-unread"), nid("new_device"));
    const rc = callsOf("notices_read").slice(-1)[0];
    check("notices: opening a row marks that one read, by its id", callsOf("notices_read").length === r0 + 1 && JSON.stringify(rc.ids) === JSON.stringify([nid("new_device")]) && mock.notices.find((n) => n.kind === "new_device").read && mock.notices.filter((n) => !n.read).length === unread - 1);
    await page.click(li(nid("new_device")) + " .person-open"); await page.waitForTimeout(120);
    check("notices: opening a read row sends nothing", callsOf("notices_read").length === r0 + 1);
    // filter
    await page.selectOption("#n-kind", "device_forgotten");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 1);
    check("notices: the kind filter asks the service for that kind", callsOf("notices").slice(-1)[0].kind === "device_forgotten" && /Device forgotten/.test(await page.textContent("#notices")));
    check("notices: the filter offers every kind in words", JSON.stringify(await page.$$eval("#n-kind option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["All kinds", "Sign-in paused (one address)", "Sign-in paused (unknown senders)", "Sign-in paused (one device)", "Sign-in paused (one person's new devices)", "New device", "Device forgotten", "Device forgotten to make room", "New device not remembered", "Passcode looked up", "Administrator's passcode replaced", "Administrator recovery", "Pause cleared", "CRM export", "Discount above 10%"]));
    // a CRM download leaves a notice of its own kind (crm_export_record, wave 3.4): it reads in words, in both languages
    check("notices: a CRM export reads as such, in English and in Russian", await page.evaluate(() => {
      const en = kindLabel("crm_export"); setLang("ru"); const ru = kindLabel("crm_export"); setLang("en");
      return en === "CRM export" && ru === "Выгрузка CRM";
    }));
    // a till sale with a discount above 10% leaves a notice of its own kind (pos_post_sale, wave 4.2a)
    check("notices: a discount above 10% reads as such, in English and in Russian", await page.evaluate(() => {
      const en = kindLabel("discount"); setLang("ru"); const ru = kindLabel("discount"); setLang("en");
      return en === "Discount above 10%" && ru === "Скидка больше 10%";
    }));
    await page.selectOption("#n-kind", "new_device");
    await page.waitForFunction(() => /Signed in on a new device/.test(document.querySelector("#notices").textContent));
    await page.selectOption("#n-kind", "signin_pause_device");
    await page.waitForSelector("#notices-empty");
    check("notices: a kind with nothing says so", (await page.textContent("#notices-empty")) === "No notices of this kind.");
    await page.selectOption("#n-kind", "");
    await page.waitForSelector("#notices");
    // mark all
    const unreadNow = mock.notices.filter((n) => !n.read).length;
    check("notices: Mark all as read is there while some are unread", unreadNow > 0 && await page.isEnabled("#notices-all"));
    const listedUnread = mock.notices.filter((n) => !n.read).map((n) => n.id);
    const nr0 = callsOf("notices_read").length;
    await page.dblclick("#notices-all");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 0);
    await page.waitForTimeout(150);
    check("notices: a double click on Mark these as read sends one request", callsOf("notices_read").length === nr0 + 1);
    const all = callsOf("notices_read").slice(-1)[0];
    check("notices: Mark these as read sends exactly the unread ids that were listed, never a null list, and everything listed is read", Array.isArray(all.ids) && JSON.stringify([...all.ids].sort()) === JSON.stringify(listedUnread.sort()) && mock.notices.every((n) => n.read) && await page.isDisabled("#notices-all") && /Mark these as read/.test(await page.textContent("#notices-all")));
    check("notices: no script errors", errors.length === 0, errors);
    await shot(page, "a05-notices");
    await ctx.close();
  });

  await run("notices failing", async () => {
    mock.reset(); mock.failNext = "notices";
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices-err");
    await page.click("#notices-err button");
    await page.waitForSelector("#notices");
    check("notices: a list that cannot be read says so, and Try again reads it", (await page.$$("#notices > li")).length === 6);
    mock.failNext = "notices_read";
    await page.click('#notices > li.is-unread .person-open');
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 4);
    check("notices: a failed mark says so, and the list read again shows the row unread", mock.notices.filter((n) => !n.read).length === 4);
    await ctx.close();
  });

  await run("fix round 1: notices", async () => {
    mock.reset();
    for (let i = 0; i < 120; i++) mock.notices.push({ id: 1000 + i, created_at: "2031-02-01T06:00:00Z", kind: "new_device", body: "Old notice " + i, ip: null, person: null, read: i % 2 === 0 });
    mock.notices.push({ id: 5000, created_at: "2031-02-02T06:00:00Z", kind: null, body: null, ip: null, person: null, read: true });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices");
    check("notices: 100 rows asked and 100 given → the line and the control appear", (await page.$$("#notices > li")).length === 100 && /^Showing the latest 100\.$/.test(await page.textContent("#notices-more-note")) && !!(await page.$("#notices-older")));
    const unreadAll = mock.notices.filter((n) => !n.read).length;
    const listedIds = await page.$$eval("#notices > li.is-unread", (ls) => ls.map((l) => Number(l.dataset.id)));
    await page.click("#notices-all");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 0);
    const sent = callsOf("notices_read").slice(-1)[0];
    check("notices: Mark these as read sends only the listed unread ids; the unread left stays above zero and is shown", JSON.stringify([...sent.ids].sort()) === JSON.stringify(listedIds.sort()) && sent.ids.length < unreadAll && mock.notices.filter((n) => !n.read).length === unreadAll - listedIds.length && mock.notices.filter((n) => !n.read).length > 0, [sent.ids.length, unreadAll]);
    await page.waitForFunction((n) => new RegExp("Unread: " + n).test(document.querySelector("#notices-unread").textContent), unreadAll - listedIds.length);
    await page.click("#notices-older");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 127);
    check("notices: Show older asks for 200; with 127 rows there is no line and no control", callsOf("notices").slice(-1)[0].limit === 200 && !(await page.$("#notices-more-note")) && !(await page.$("#notices-older")));
    check("notices: a null body and a null kind show no 'null'", !/null/.test(await page.textContent("#notices")));
    check("notices: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset(); mock.old = true;
    for (let i = 0; i < 200; i++) mock.notices.push({ id: 1000 + i, created_at: "2031-02-01T06:00:00Z", kind: "new_device", body: "Old " + i, ip: null, person: null, read: true });
    const o = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await o.page.waitForSelector("#notices");
    await o.page.click("#notices-older");
    await o.page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 200);
    check("notices, the service from before: at 200 the line says older ones are not shown and there is no control", /^Showing the latest 200\. Older notices are not shown\.$/.test(await o.page.textContent("#notices-more-note")) && !(await o.page.$("#notices-older")));
    await o.ctx.close();
    mock.reset();
    const s6 = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await s6.page.waitForSelector("#notices");
    check("notices: 6 rows → no line and no control", !(await s6.page.$("#notices-more-note")) && !(await s6.page.$("#notices-older")));
    await s6.ctx.close();
  });

  // Marked read while another kind is chosen: looked up among the rows it stood in, not among the new ones (the review's P3).
  await run("notices: read, and another kind", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/notices" });
    await page.waitForSelector("#notices");
    const id = (kind) => mock.notices.find((n) => n.kind === kind).id, li = (n) => `#notices > li[data-id="${n}"]`, unread = () => mock.notices.filter((n) => !n.read).length;
    const idle = () => page.waitForFunction(() => !S.notices.busy && !Object.keys(S.saves).length);
    const said = async (re) => { await page.waitForFunction((r) => [...document.querySelectorAll("#toast, #toast-stay p")].some((n) => new RegExp(r).test(n.textContent)), re.source); return toastText(page); };
    // the service breaks before the change: nothing was saved
    mock.delay.notices_read = 300; mock.failNext = "notices_read";
    await page.click(li(id("new_device")) + " .person-open"); await page.selectOption("#n-kind", "device_forgotten");
    const t1 = await said(/saved/); await idle();
    check("read, another kind chosen, not saved: said so", /It was not saved\. Try again\.$/.test(t1) && !mock.notices.find((n) => n.kind === "new_device").read && (await page.textContent("#notices-unread")) === "Unread, all kinds: " + unread(), t1);
    await page.selectOption("#n-kind", ""); await page.waitForSelector(li(id("new_device")) + ".is-unread"); await idle();
    check("read, another kind chosen, not saved: it stands there unread", true);
    // the answer is lost after the change: saved, and the count follows
    await page.waitForTimeout(4300); mock.lost.notices_read = "drop";
    await page.click(li(id("new_device")) + " .person-open"); await page.selectOption("#n-kind", "device_forgotten");
    await page.waitForFunction(() => /^It was saved\./.test(document.querySelector("#toast").textContent) && document.querySelector("#toast").classList.contains("show")); await idle();
    check("read, another kind chosen, the answer lost: saved, looked up where it stands", mock.notices.find((n) => n.kind === "new_device").read && (await page.textContent("#notices-unread")) === "Unread, all kinds: " + unread());
    delete mock.delay.notices_read;
    // the count stands only beside an answer, and nothing that is not on the screen can be marked
    mock.failNext = "notices"; await page.selectOption("#n-kind", "crm_export"); await page.waitForSelector("#notices-err");
    check("the unread count does not stand beside an error, and there is nothing to mark", !(await page.$("#notices-unread")) && await page.isDisabled("#notices-all"));
    check("read, another kind: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Each kind says its sentence from its values, in the page's language; without values the stored sentence stands.
  await run("notices: every kind in words", async () => {
    mock.reset(); mock.notices.length = 0;
    const said = {
      new_device: [{ device: 33, label: "Chrome on Android" }, "Signed in on a new device: Chrome on Android (#33).", "Вход с нового устройства: Chrome on Android (#33)."],
      device_forgotten: [{ device: 12, name: "Old till iPad", label: "Safari on iPad" }, "Device forgotten: Old till iPad (#12).", "Устройство забыто: Old till iPad (#12)."],
      device_dropped: [{ device: 9, name: null, label: null }, "An old device was forgotten to make room for a new one: #9.", "Старое устройство забыто, чтобы запомнить новое: #9."],
      device_full: [{ count: 8, label: "Safari on Mac" }, "A new device (Safari on Mac) was not remembered: this person already has 8 remembered devices, all used by others too. Forget one in Devices.", "Новое устройство (Safari on Mac) не запомнено: у этого сотрудника их уже 8, и всеми пользуются и другие. Забудьте одно из них в разделе «Устройства»."],
      signin_pause_device: [{ device: 12, count: 5 }, "5 wrong passcodes on one remembered device (#12); that device is paused for 15 minutes.", "Неверных кодов с одного запомненного устройства (#12): 5. Вход с него приостановлен на 15 минут."],
      signin_pause_person: [{ count: 40 }, "40 wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.", "Неверных кодов с устройств, появившихся у одного сотрудника за 24 часа: 40. Вход с них приостановлен на 15 минут."],
      signin_pause_address: [{ count: 5 }, "5 wrong passcodes from one address; that address is paused for 15 minutes.", "Неверных кодов с одного адреса: 5. Вход с него приостановлен на 15 минут."],
      signin_pause_outside: [{ count: 20 }, "20 wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.", "Неверных кодов с неизвестных адресов: 20. Вход с неизвестных адресов приостановлен на 15 минут."],
      passcode_shown: [{ who: "Zz Tessa Boss", whose: "Zz {who} Rep" }, "Passcode looked up: Zz {who} Rep, by Zz Tessa Boss.", "Просмотрен код доступа: Zz {who} Rep. Кто смотрел: Zz Tessa Boss."],
      passcode_replaced: [{ who: "Zz Tessa Boss", whose: "Zz Peter Peek" }, "New passcode for an administrator: Zz Peter Peek, issued by Zz Tessa Boss.", "Новый код доступа администратора: Zz Peter Peek. Кто выдал: Zz Tessa Boss."],
      crm_export: [{ who: "Zz Lena Lead", list: "birthdays", rows: 1, phones: true }, "CRM export by Zz Lena Lead: birthday list, 1 row, with phone numbers.", "Выгрузка CRM, Zz Lena Lead: список дней рождения, 1 строка, с телефонами."],
    };
    const labels = { device_dropped: ["Device forgotten to make room", "Устройство забыто ради нового"], device_full: ["New device not remembered", "Новое устройство не запомнено"], passcode_shown: ["Passcode looked up", "Просмотр кода доступа"], passcode_replaced: ["Administrator's passcode replaced", "Новый код администратора"] };
    for (const [k, [data]] of Object.entries(said)) { mock.note(k, "STORED " + k, { data, person: "Zz Rita Rep" }); mock.note(k, "Kept as written: " + k + "."); }
    mock.note("crm_export", "x", { data: { who: "Zz Lena Lead", list: "list", rows: 312, phones: false } });
    mock.note("new_device", "Values of another shape.", { data: { something: 1 } });
    mock.note("signin_pause_address", "Values without the count.", { data: {} });
    for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, lang, hash: "#/notices" }), at = lang === "en" ? 1 : 2, bad = [];
      await page.waitForSelector("#notices");
      const got = await page.$$eval("#notices > li", (ls) => ls.map((l) => [l.querySelector(".ntc-kind").textContent, l.querySelector(".ntc-body").textContent]));
      const bodies = got.map((x) => x[1]);
      for (const [k, v] of Object.entries(said)) { if (!bodies.includes(v[at])) bad.push(v[at]); if (!bodies.includes("Kept as written: " + k + ".")) bad.push("stored " + k); }
      check(lang + ": every kind says its sentence from its values; without values the stored one stands", bad.length === 0 && !bodies.some((b) => /STORED|undefined|null/.test(b)), [bad, bodies]);
      check(lang + ": the client list, several rows, without phones", bodies.includes(lang === "en" ? "CRM export by Zz Lena Lead: client list, 312 rows, without phone numbers." : "Выгрузка CRM, Zz Lena Lead: список клиентов, 312 строк, без телефонов."), bodies[2]);
      check(lang + ": values that do not make the sentence: the stored one", bodies.includes("Values of another shape.") && bodies.includes("Values without the count."));
      check(lang + ": the four new kinds have their names, in the rows and in the filter", Object.entries(labels).every(([, l]) => got.some((x) => x[0] === l[at - 1])) && await page.$$eval("#n-kind option", (os, ls) => ls.every((l) => os.some((o) => o.textContent === l)), Object.values(labels).map((l) => l[at - 1])), got.map((x) => x[0]));
      check(lang + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("notices: to the end", async () => {
    mock.reset(); mock.notices.length = 0;
    const at = (i) => new Date(Date.UTC(2031, 1, 1) + i * 60000).toISOString();
    for (let i = 0; i < 330; i++) mock.note("new_device", "Old " + i, { at: at(i), read: i !== 5 });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices");
    const ids = () => page.$$eval("#notices > li", (ls) => ls.map((l) => Number(l.dataset.id))), n = (k) => page.waitForFunction((x) => document.querySelectorAll("#notices > li").length === x && !S.notices.busy, k);
    await n(100); await page.click("#notices-older"); await n(200);
    // new ones come meanwhile
    for (let i = 0; i < 3; i++) mock.note("new_device", "Fresh " + i, { at: at(1000 + i) });
    await page.click("#notices-older"); await n(300);
    let l = await ids();
    check("older: new ones that came meanwhile stand at the top, and none stands twice", new Set(l).size === 300 && l[0] === mock.notices[0].id && JSON.stringify(l) === JSON.stringify(mock.notices.slice(0, 300).map((x) => x.id)));
    await page.click("#notices-older"); await n(333); l = await ids();
    check("older: goes on to the first notice, then there is no more to ask for", l[332] === mock.notices[332].id && new Set(l).size === 333 && !(await page.$("#notices-older")) && !(await page.$("#notices-more-note")) && callsOf("notices").some((c) => c.before));
    // one far down marked read: the list keeps its length and the person's place
    const old = mock.notices.find((x) => x.body === "Old 5").id;
    await page.click(`#notices > li[data-id="${old}"] .person-open`); await page.waitForFunction(() => !Object.keys(S.saves).length); await n(333);
    check("older: one of the last marked read: every row stays", mock.notices.find((x) => x.id === old).read && !(await page.$(`#notices > li[data-id="${old}"].is-unread`)) && await page.evaluate(() => scrollY > 1000));
    // a page that does not come: what is there stays, and the reason is said
    await page.click("#refresh"); await n(333); await go(page, "#/devices"); await go(page, "#/notices"); await n(100);
    mock.failNext = "notices"; await page.click("#notices-older"); await page.waitForFunction(() => document.querySelector("#toast-stay"));
    check("older: one that cannot be read is said, and what stands there stays", (await ids()).length === 100 && await page.isEnabled("#notices-older"));
    check("older: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("more than five hundred marked read", async () => {
    mock.reset(); for (let i = 0; i < 620; i++) mock.note("new_device", "Many " + i, { person: "Zz Rita Rep" });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" }), unread = () => mock.notices.filter((n) => !n.read).length;
    await page.waitForSelector("#notices"); await page.evaluate(() => { S.notices.limit = 600; return load("notices"); }); await page.waitForFunction(() => S.notices.data.rows.length === 600);
    const was = unread(), quiet = () => page.waitForFunction(() => !Object.keys(S.saves).length && !S.notices.busy);
    await page.click("#notices-all"); await quiet();
    const sent = callsOf("notices_read").map((c) => c.ids.length);
    check("six hundred on the screen: all of them are marked, five hundred at a time, and no others", sent.join() === "500,100" && unread() === was - 600 && !(await page.$("#toast-stay")), [sent, was, unread(), await stayText(page)]);
    check("and the number that is left is right", new RegExp("\\b" + unread() + "$").test(await page.textContent("#notices-unread")), await page.textContent("#notices-unread"));
    // the second half does not come through: what was not marked can be marked again
    for (const n of mock.notices) n.read = false;
    await page.evaluate(() => load("notices")); await quiet(); await page.evaluate(() => { const real = api; let k = 0; api = (a, b) => (a === "notices_read" && ++k === 2 ? Promise.reject(Object.assign(new Error("Too many requests."), { status: 429 })) : real(a, b)); window.__back = () => { api = real; }; });
    // the reading that follows is slow, and then lost: what the service took is shown read at once, not when a reading comes
    const left = () => page.evaluate(() => [document.querySelectorAll("#notices > li.is-unread").length, document.querySelector("#notices-unread").textContent.replace(/\D/g, "")].join());
    const asked = callsOf("notices").length; mock.delay.notices = 900; mock.failNext = "notices";
    await page.click("#notices-all"); await page.waitForSelector("#toast-stay"); await quiet();
    check("the second half is refused: said, the first stays read, the rest unread", unread() === mock.notices.length - 500 && (await left()) === "100," + unread(), [unread(), mock.notices.length, await left()]);
    for (let i = 0; i < 80 && callsOf("notices").length === asked; i++) await page.waitForTimeout(50);
    delete mock.delay.notices; await page.waitForTimeout(1100);
    check("and the reading after it is lost: still so", callsOf("notices").length > asked && mock.failNext === null && (await left()) === "100," + unread(), [callsOf("notices").length - asked, mock.failNext, await left()]);
    await page.evaluate(() => window.__back()); await page.click("#notices-all"); await quiet();
    check("pressed again: the rest", callsOf("notices_read").pop().ids.length === 100 && !(await page.$("#notices > li.is-unread")));
    check("more than five hundred: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("notices layout", async () => {
    for (const lang of ["en", "ru"]) {
      mock.reset(); mock.note("device_full", "x", { person: "Zz Очень Длинное Имя Двойная-Фамилия", ip: "2001:db8:85a3:8d3:1319:8a2e:370:7348", data: { count: 8, label: "Safari on iPad" } });
      mock.note("crm_export", "ZzSolidAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", {});
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { lang, keep: true, hash: "#/notices" }), bad = [];
      await page.waitForSelector("#notices");
      for (const w of [360, 390, 600, 720, 820, 1024, 1280, 1850]) {
        await page.setViewportSize({ width: w, height: 900 });
        const g = await page.evaluate(() => {
          const out = [], box = (n) => n.getBoundingClientRect(), frame = document.querySelector("#notices").closest(".frame"), fr = box(frame);
          if (document.documentElement.scrollWidth > innerWidth) out.push("page slides");
          for (const n of document.querySelectorAll("#screen-notices *")) { const r = box(n); if (r.width > 1 && r.right > innerWidth - 15) { out.push("outside: " + n.className); break; } }
          for (const li of document.querySelectorAll("#notices > li")) {
            const b = box(li.firstElementChild), r = box(li), cs = getComputedStyle(li.firstElementChild), un = li.classList.contains("is-unread");
            if (Math.abs(b.width - (fr.width - 2)) > 1 || r.height - b.height > 1.5 || b.height < 44) out.push("the row is not one target");
            if ((parseFloat(cs.borderLeftWidth) === 3 && cs.borderLeftColor === "rgb(8, 41, 102)") !== un || (cs.backgroundColor === "rgb(238, 241, 247)") !== un || !!li.querySelector(".tag.act") !== un) out.push("unread is not told apart");
            if (!li.matches(":last-child") && getComputedStyle(li).borderBottomColor !== "rgb(211, 220, 233)") out.push("no line between");
          }
          for (const n of document.querySelectorAll("#n-kind, #notices-all, #refresh")) if (box(n).height < 43.5) out.push("small: " + n.id);
          return [...new Set(out)];
        });
        const head = await page.evaluate(() => { const t = document.querySelector(".page-head"); return t.contains(document.querySelector("#n-kind")) && t.contains(document.querySelector("#notices-all")); });
        if (!head) g.push("the filter is not on the title row");
        if (g.length) bad.push(w + " " + g.join("; "));
      }
      check(lang + " notices layout: 360 to 1850 px: one frame, whole rows, unread with fill, edge and tag, the filter beside the title", bad.length === 0, bad);
      // how old the list is stands on the title's line, with a kind chosen and without: the head does not jump
      const apart = [], one = () => page.evaluate(() => { const mid = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top + r.height / 2; }; return Math.abs(mid(".page-name .title") - mid("#refresh")) < 4 && Math.abs(mid("#as-of") - mid("#refresh")) < 4; });
      for (const kind of ["", "new_device"]) {
        await page.selectOption("#n-kind", kind); await page.waitForFunction(() => !S.notices.busy);
        for (const w of [600, 720, 768, 820, 900, 901, 1024, 1180, 1280, 1366, 1440, 1600, 1850, 1920]) { await page.setViewportSize({ width: w, height: 900 }); if (!(await one())) apart.push(w + (kind ? " with a kind" : "")); }
      }
      check(lang + " notices layout: title, time and Refresh on one line from 600 to 1920 px, with a kind and without", apart.length === 0, apart);
      check(lang + " notices layout: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });
};
