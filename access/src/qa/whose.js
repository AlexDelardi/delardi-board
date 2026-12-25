// Whose rights, whose passcode, whose refusal: the name is there wherever something is done to a person. (Run by qa/test.js.)
const { mock, check, setup, yes, person, choose, openCard, stayText, cell, noHScroll, CF } = require("./lib");

const D = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 }, NINA = "Zz Nina New", RITA = "Zz Rita Rep", PETER = "Zz Peter Peek";
const wait = (p, n) => p.waitForTimeout(n);
// is this seen whole under the bar and the tabs, with nothing over it?
const seen = (page, sel) => page.evaluate((sel) => {
  const n = document.querySelector(sel), r = n && n.getBoundingClientRect(), bar = document.querySelector(".kit-top").getBoundingClientRect().bottom;
  if (!r || !r.width || getComputedStyle(n).visibility === "hidden") return false;
  const over = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
  return r.top >= bar - 1 && r.bottom <= innerHeight && !!over && (n === over || n.contains(over));
}, sel);
const centre = (page, sel) => page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: "center", behavior: "instant" }), sel).then(() => wait(page, 80));
const warned = (page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
const crowd = () => { const pat = person(NINA); for (let i = 0; i < 40; i++) mock.people.push({ ...pat, person_id: "00000000-0000-4000-8000-0000000009" + String(10 + i), name: "Zz Row " + i, rights: { ...pat.rights } }); };

module.exports = async (run, browser) => {
  for (const [name, view] of [["phone", PHONE], ["iPad upright", { width: 768, height: 1024 }], ["computer", D]]) await run("the name stays in sight (" + name + ")", async () => {
    const { page, ctx, errors } = await setup(browser, view, { hash: "#/rights", touch: name !== "computer" });
    for (const k of ["can_use_backoffice_tasks", "can_manage_access"]) {
      await centre(page, await cell(page, RITA, k));
      check(name + ", at " + k + ": whose rights they are stays in sight", await seen(page, "#rights-of") && /Zz Rita Rep/.test(await page.textContent("#rights-of")));
    }
    // the keyboard goes up the rows: the one it is on is not under the name
    await page.focus('.cell[data-right="can_manage_access"]');
    let hid = 0;
    for (let i = 0; i < 14; i++) { await page.keyboard.press("Shift+Tab"); if (await page.evaluate(() => { const a = document.activeElement, h = document.querySelector("#rights-host > .phead").getBoundingClientRect(); return a.matches(".cell") && a.getBoundingClientRect().top < h.bottom - 1; })) hid++; }
    check(name + ": going up with the keyboard no right stands under the name", hid === 0, hid);
    await page.evaluate(() => { location.hash = "#/people"; }); await page.waitForSelector("#screen-people");
    await openCard(page, RITA); await page.setViewportSize({ width: view.width, height: Math.min(view.height, 700) }); await centre(page, "#pass-new");
    check(name + ": the name on the card, at its passcode", await seen(page, "#panel-title") && await seen(page, "#panel-close"));
    check(name + ": nothing goes past the right edge", await noHScroll(page));
    check(name + ", the name in sight: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("a short window keeps its room", async () => {
    const { page, ctx } = await setup(browser, { width: 844, height: 390 }, { hash: "#/rights", touch: true });
    await centre(page, await cell(page, RITA, "can_use_backoffice_tasks"));
    check("a phone on its side: the name goes with the page", !(await seen(page, "#rights-of")));
    await ctx.close();
  });
  await run("back to the row", async () => {
    for (const screen of ["rights", "people"]) {
      mock.reset(); crowd();
      const { page, ctx, errors } = await setup(browser, { width: 1024, height: 768 }, { keep: true, hash: "#/" + screen });
      check(screen + ": nobody chosen, no way back to a row", !(await page.isVisible(".to-row")));
      await page.fill("#who-q", "Zz"); await choose(page, "Zz Row 35"); await wait(page, 150);
      check(screen + ": somebody far down is chosen, their row is out of sight: the way back is there", await seen(page, ".to-row"));
      await page.click(".to-row"); await wait(page, 80);
      check(screen + ": it brings the row back, with the keyboard on it, and the search as it was", await page.evaluate(() => document.activeElement.matches(".is-chosen .person-open")) && await seen(page, ".is-chosen .person-open") && (await page.inputValue("#who-q")) === "Zz");
      check(screen + ": the row is in sight: no way back is offered", !(await seen(page, ".to-row")));
      await page.fill("#who-q", "Row 1"); await wait(page, 80);
      check(screen + ": the search leaves the row out: nothing is offered that leads nowhere", !(await seen(page, ".to-row")));
      check(screen + ", back to the row: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
    mock.reset(); crowd();
    const { page, ctx } = await setup(browser, PHONE, { keep: true, hash: "#/rights", touch: true });
    await choose(page, "Zz Row 35"); await wait(page, 100);
    check("a phone has the picker: no way back to a row", !(await page.isVisible(".to-row")));
    await ctx.close();
  });
  for (const lang of ["en", "ru"]) await run("a long name beside the way back to its row (" + lang + ")", async () => {
    mock.reset(); crowd(); const long = person("Zz Row 35"); long.name = "Zz Aleksandra Konstantinova-Ostrovskaya";
    const { page, ctx, errors } = await setup(browser, { width: 768, height: 700 }, { keep: true, lang, hash: "#/people/" + long.person_id }), bad = [], words = lang === "ru" ? "Показать в списке" : "Show in the list";
    await page.waitForSelector("#panel-title");
    for (const w of [720, 768, 820, 899, 900, 959, 960, 1024]) {
      await page.setViewportSize({ width: w, height: 700 }); await page.evaluate(() => scrollTo(0, 0)); await wait(page, 100);
      const g = await page.evaluate(() => { const n = document.querySelector("#panel-title"), b = document.querySelector(".one .to-row"), r = b.getBoundingClientRect(); return { lines: Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)), w: Math.round(r.width), h: Math.round(r.height), text: b.innerText.trim(), says: b.getAttribute("aria-label"), title: b.title }; });
      if (!(await seen(page, ".one .to-row"))) bad.push(w + ": no way back");
      if (g.lines > 2) bad.push(w + ": the name in " + g.lines + " lines");
      if (g.says !== words || g.title !== words || g.text !== (w < 960 ? "↑" : words) || g.w < 44 || g.h < 44) bad.push([w, JSON.stringify(g)].join(" "));
    }
    check(lang + ": a name of 39 letters takes two lines at most, the button is a sign with its words below 960 px", bad.length === 0, bad);
    await page.setViewportSize({ width: 768, height: 700 }); await page.click(".one .to-row"); await wait(page, 80);
    check(lang + ": the sign brings the row back", await page.evaluate(() => document.activeElement.matches(".is-chosen .person-open")));
    check(lang + ", a long name: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  for (const lang of ["en", "ru"]) await run("a passcode nobody can look up again (" + lang + ")", async () => {
    const { page, ctx, errors } = await setup(browser, PHONE, { lang, touch: true });
    await openCard(page, PETER); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog");
    const box = () => page.$("#code-dialog").then((n) => !!n);
    check(lang + " another administrator's: the browser asks before the page goes", await warned(page));
    check(lang + " no ×, one button that says it was noted", !(await page.$("#code-dialog-close")) && (await page.textContent("#code-ok")) === (lang === "ru" ? "Код записан" : "I have noted it"), await page.textContent("#code-ok"));
    await page.mouse.click(5, 5); await page.keyboard.press("Escape"); await page.evaluate(() => history.back()); await wait(page, 200);
    check(lang + " a tap beside it, Escape and Back leave it there", await box());
    await page.click("#code-ok"); await wait(page, 100);
    check(lang + " noted: gone, and the page may go", !(await box()) && !(await warned(page)));
    check(lang + " another administrator's: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("a passcode that can be looked up", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, RITA); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog");
    check("somebody else's: closed as ever, the page may go", !!(await page.$("#code-dialog-close")) && (await page.textContent("#code-ok")) === "Close" && !(await warned(page)));
    await ctx.close();
  });
  for (const lang of ["en", "ru"]) await run("a refusal names whose it is (" + lang + ")", async () => {
    const { page, ctx, errors } = await setup(browser, D, { lang }), ru = lang === "ru";
    const said = async (what, re) => { await page.waitForSelector("#toast-stay"); await wait(page, 150); const t = await stayText(page); check(lang + " " + what + ": said with the name and what it was", re.test(t), t); };
    const shut = () => page.evaluate(() => stayOff(() => true));
    const why = ru ? "[А-Я].+" : "Something went wrong on the server\\..*";
    await openCard(page, NINA); mock.failNext = "new_passcode"; await page.click("#pass-new"); await yes(page);
    await said("a new passcode", new RegExp((ru ? "^Новый код доступа: Zz Nina New\\. " : "^New passcode for Zz Nina New: ") + why));
    await openCard(page, RITA);
    check(lang + " and it still says so beside somebody else's card", /Zz Nina New/.test(await stayText(page))); await shut();
    mock.failNext = "show_passcode"; await page.click("#pass-show"); await said("a look-up", new RegExp((ru ? "^Код доступа: Zz Rita Rep\\. " : "^Passcode for Zz Rita Rep: ") + why)); await shut();
    mock.failNext = "tasks_of"; await page.click("#panel-switch"); await said("switching off, the counts", new RegExp((ru ? "^Отключение: Zz Rita Rep\\. " : "^Switching off Zz Rita Rep: ") + why)); await shut();
    mock.tasks.length = 0; mock.failNext = "switch_off"; await page.click("#panel-switch"); await yes(page); await said("switching off", new RegExp((ru ? "^Отключение: Zz Rita Rep\\. " : "^Switching off Zz Rita Rep: ") + why)); await shut();
    await openCard(page, "Zz Gone Gary"); mock.failNext = "save_person";
    if (await page.isEnabled("#panel-switch")) { await page.click("#panel-switch"); await yes(page); await said("switching on", new RegExp((ru ? "^Включение: Zz Gone Gary\\. " : "^Switching on Zz Gone Gary: ") + why)); await shut(); }
    await page.evaluate(() => { location.hash = "#/rights"; }); await page.waitForSelector("#screen-rights");
    const stock = await cell(page, RITA, "can_view_stock"); mock.failNext = "set_right"; await page.click(stock);
    await said("a right", new RegExp((ru ? "^Zz Rita Rep, «.+»\\. " : '^Zz Rita Rep, "See stock": ') + why));
    mock.failNext = "set_right"; await page.click(await cell(page, NINA, "can_view_crm")); await wait(page, 300);
    check(lang + " two that were refused: two lines, each with its name", (await page.$$eval("#toast-stay p", (l) => l.map((n) => n.textContent.slice(0, 11)).join())) === RITA + "," + NINA, await page.$$eval("#toast-stay p", (l) => l.map((n) => n.textContent)));
    check(lang + " refusals: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("the words of the task rights", async () => {
    for (const [lang, want] of [["en", ["View and work on Shop floor tasks.", "View and work on Backoffice tasks.", "Backoffice tasks marked sensitive.", "See sensitive tasks"]], ["ru", ["Видеть и вести задачи бутика.", "Видеть и вести задачи бэк-офиса.", "Задачи бэк-офиса с отметкой «Конфиденциально».", "Видеть конфиденциальные задачи"]]]) {
      const { page, ctx } = await setup(browser, D, { lang, hash: "#/rights" }); await cell(page, RITA, "can_view_sensitive");
      const text = await page.textContent("#rights-host");
      check(lang + ": the words the tasks themselves use", want.every((w) => text.includes(w)) && !/ribbon|закрыт/i.test(text), want.filter((w) => !text.includes(w)));
      await ctx.close();
    }
  });
};
