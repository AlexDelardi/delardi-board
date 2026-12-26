// The Task tracker's checks: every refusal has its Russian words; a refusal stays until it is closed; a lock says what was lost. (node qa/test.js words)
const { fs, path, mock, check, setup, login, loaded, handedOver, openMenu, closeMenu, other, taskOf, stayed, toastOn, undoText, reading, edit } = require("./lib");

const ROOT = path.join(__dirname, "..", "..", "..");
const wide = { width: 1280, height: 800 };
const lost = "The page was locked before what you typed was saved. Look at the task and type again what is missing.";
const lostRu = "Страница заблокировалась раньше, чем сохранилось введённое. Проверьте задачу и введите недостающее ещё раз.";

// Every sentence the service can refuse with, read where it is written: the database functions and tasks-api.
function refusals() {
  const dir = path.join(ROOT, "db", "functions"), sql = fs.readdirSync(dir).filter((f) => /^tsk_.*\.sql$/.test(f));
  const out = new Map(), put = (s, where) => out.set(s.replace(/''/g, "'"), where);
  for (const f of sql) for (const m of fs.readFileSync(path.join(dir, f), "utf8").matchAll(/raise exception '((?:[^']|'')+)'/g)) put(m[1], f);
  const api = fs.readFileSync(path.join(ROOT, "tasks", "src", "api", "index.ts"), "utf8");
  // the names a sentence with a gap is said with: uuid(x, "task") → "That is not a valid task reference."
  const names = (fn) => [...new Set([...api.matchAll(new RegExp("\\b(?:" + fn + ")\\([^;]*?, \"([a-z_ ]+)\"\\)", "g"))].map((m) => m[1]))];
  for (const m of api.matchAll(/(?:new HttpErr\(\d{3}, |json\(\{ error: )(?:"([^"]+)"|`([^`]+)`)/g)) {
    if (m[1]) { put(m[1], "tasks-api"); continue; }
    if (/^That is not a valid \$\{what\}/.test(m[2])) names("uuid").forEach((n) => put(m[2].replace("${what}", n), "tasks-api"));
    else if (/^\$\{field\} must be an object/.test(m[2])) names("obj").forEach((n) => put(m[2].replace("${field}", n), "tasks-api"));
    else if (/^Unknown action/.test(m[2])) put("Unknown action: {a}", "tasks-api");
    else if (!/^database rejected/.test(m[2])) put(m[2], "tasks-api: a sentence of a kind this check does not know");
  }
  for (const m of api.matchAll(/^const (?:MSG_\w+|NO_ACCESS|OPEN_FROM_PAGE) = "([^"]+)"/gm)) put(m[1], "tasks-api");
  return { out, files: sql.length };
}

module.exports = async (run, browser) => {
  await run("refusals in russian", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "lead", lang: "ru" });
    const mine = await page.evaluate(() => Object.values(RU).filter((v) => /(Сохраня|сохраня|Загружа|Обновля|Добавля|Проверя|Отправля)ю[ …]/.test(v)));
    check("ru: what the page is doing is said as in the other tools (Сохраняем…, Загружаем…)", mine.length === 0 && (await page.evaluate(() => tr("Saving…"))) === "Сохраняем…", mine);
    const { out, files } = refusals();
    check("words: the database functions and the service were read", files >= 9 && out.size >= 30 && out.has("Give the task a title.") && out.has("The due date must be a date.") && out.has("That is not a valid task reference."), [files, out.size, [...out.keys()]]);
    const none = await page.evaluate((list) => list.filter((s) => (tr(s) === s && !(s === "Unknown action: {a}" && fault(400, "Unknown action: zz").say() !== "Unknown action: zz")) || !/[а-яё]/i.test(fault(400, s).say())), [...out.keys()]);
    check("words: every refusal has Russian words", none.length === 0, none.map((s) => s + " (" + out.get(s) + ")"));
    // the sentence of the step that comes with the database (a sensitive task for somebody who cannot see it)
    check("words: the coming refusal of a wrong owner has them too", await page.evaluate(() => /[а-я]/.test(tr("That person cannot see sensitive tasks. Choose another person."))));
    // one of them on the page
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.fill("#t-title", "Zz words");
    net.save = [{ say: [409, "A checklist takes up to 40 steps."] }];
    await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])");
    check("words: a refused save says it in Russian", (await page.textContent("#panel-err")) === "В чек-листе может быть не больше 40 шагов.", await page.textContent("#panel-err"));
    await page.evaluate(() => setLang("en"));
    check("words: and in English after the language is changed", (await page.textContent("#panel-err")) === "A checklist takes up to 40 steps.");
    check("words: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("a refusal stays", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "lead" });
    net.save = "refused";
    const quick = async (title) => { await page.click(`main .task:has-text('${title}') .quick`); };
    await page.evaluate(() => { location.hash = "#/team"; }); await page.waitForSelector("#cols .task");
    await quick("Polish the window"); await page.waitForSelector("#toast-stay p");
    await quick("Check the strap"); await page.waitForFunction(() => document.querySelectorAll("#toast-stay p").length === 2);
    await quick("Check the strap"); await page.waitForTimeout(3500);
    check("stays: two refusals, each with its task, the same one said once, still there after the passing word would have gone", JSON.stringify(await stayed(page)) === JSON.stringify(["Polish the window display: Something went wrong on the server.", "Check the strap order: Something went wrong on the server."]), await stayed(page));
    check("stays: read out as an alert, and it can be closed", (await page.getAttribute("#toast-stay", "role")) === "alert" && (await page.$$eval("#toast-stay button", (n) => n.every((b) => b.getAttribute("aria-label") === "Close" && b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44))));
    await page.evaluate(() => { document.querySelector("#tab-my").click(); }); await page.waitForSelector("#screen-my");
    check("stays: on another screen too", (await stayed(page)).length === 2);
    await page.click("#toast-stay button >> nth=0");
    check("stays: × closes its own line only", (await stayed(page)).join() === "Check the strap order: Something went wrong on the server.");
    delete net.save;
    await page.evaluate(() => { document.querySelector("#tab-team").click(); }); await page.waitForSelector("#cols .task");
    await quick("Polish the window"); await undoText(page); await page.waitForTimeout(600);
    await quick("Polish the window"); await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));          // taken back by its box
    const box = await page.evaluate(() => { const a = document.querySelector("#toast").getBoundingClientRect(), b = document.querySelector("#toast-stay").getBoundingClientRect(); return a.bottom <= b.top; });
    check("stays: the passing word stands above it", (await toastOn(page)) === "Undone." && box);
    await page.waitForTimeout(3300);
    check("stays: a passing word goes after 3 seconds", (await toastOn(page)) === "");
    await page.evaluate(() => lockDown()); await handedOver(page);
    check("stays: a lock takes everything away", !(await page.$("#toast-stay")));
    check("stays: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("lost by a lock", async () => {
    // the session ends while somebody saves
    const { ctx, page, errors, net } = await setup(browser, wide, { pass: "rep" });
    const id = taskOf("Call back about the ring size").task_id;
    const open = async () => { await page.evaluate((i) => openTask(i), id); await reading(page); };
    await open(); await edit(page); await page.fill("#t-notes", "Zz typed for nothing");
    net.task = ["401"]; await page.click("#panel-save"); await handedOver(page);
    check("lost: nothing typed is kept anywhere", await page.evaluate(() => { const all = [document.body.textContent]; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) all.push(s.getItem(s.key(i))); return !all.some((v) => /typed for nothing/.test(v || "")); }));
    await login(page, "rep"); await loaded(page); await page.waitForSelector("#toast-stay p");
    check("lost: signed in again: the page says so, and the task is open to look at", (await stayed(page)).join() === lost && (await page.evaluate(() => S.panel && S.panel.id)) === id, await stayed(page));
    await page.reload(); await loaded(page); await page.waitForTimeout(100);
    check("lost: said once", (await stayed(page)).length === 0);
    // the idle lock with only a comment typed; Russian
    await reading(page); await page.fill("#t-comment", "Zz never sent");
    await page.evaluate(() => { localStorage.setItem("delardi_lang", "ru"); lockDown(); }); await handedOver(page);
    await login(page, "rep"); await loaded(page); await page.waitForSelector("#toast-stay p");
    check("lost: a comment too, in Russian", (await stayed(page)).join() === lostRu, await stayed(page));
    await page.evaluate(() => localStorage.setItem("delardi_lang", "en")); await page.reload(); await loaded(page);
    // nothing typed: nothing said
    await page.evaluate(() => lockDown()); await handedOver(page); await login(page, "rep"); await loaded(page); await page.waitForTimeout(100);
    check("lost: nothing typed, nothing said", (await stayed(page)).length === 0);
    // another person on the same iPad hears nothing of it
    await reading(page); await page.fill("#t-comment", "Zz never sent either");
    await page.evaluate(() => lockDown()); await handedOver(page); await login(page, "lead"); await loaded(page); await page.waitForTimeout(100);
    check("lost: another person is not told", (await stayed(page)).length === 0);
    await login(page, "rep"); await loaded(page); await page.waitForTimeout(100);
    check("lost: and it is not said later either", (await stayed(page)).length === 0);
    check("lost: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};
