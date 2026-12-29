// The Labels checks: every English sentence has its Russian one; the page in both languages at 360, 768 and 1280 px (no
// sideways scroll bar, controls of 44 px, the bar at the bottom in one row); the list on paper. (node qa/test.js words)
const { fs, path, mock, BUILT, check, setup, still, noHScroll, rowsOf, words, shot } = require("./lib");

const ROOT = path.join(__dirname, "..", "..", "..");
const SRC = path.join(__dirname, "..");
const wide = { width: 1280, height: 800 };
const OWN = ["app.js", "words.js", "data.js", "list.js", "printing.js"];                      // the page's own scripts (qr.js, tagwords.js and tagdraw.js draw the tag, whose words are Russian)

// Every sentence the service can refuse with, read where it is written: labels-api, and the database functions it calls
// with whatever those call in turn.
function refusals() {
  const api = fs.readFileSync(path.join(SRC, "api", "index.ts"), "utf8"), dir = path.join(ROOT, "db", "functions");
  const out = new Map(), put = (s, where) => out.set(s.replace(/''/g, "'"), where);
  const files = [], todo = [...new Set([...api.matchAll(/\bcall\("(lbl_\w+)"/g)].map((m) => m[1]))];
  while (todo.length) {
    const fn = todo.shift(), f = fn + ".sql";
    if (files.includes(f) || !fs.existsSync(path.join(dir, f))) continue;
    files.push(f);
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of sql.matchAll(/raise exception '((?:[^']|'')+)'/g)) put(m[1], f);
    for (const m of sql.matchAll(/\b(lbl_\w+)\s*\(/g)) if (m[1] !== fn) todo.push(m[1]);
  }
  // the names a sentence with a gap is said with: uuid(x, "piece") → "That is not a valid piece reference."
  const names = (fn, at) => [...new Set([...api.matchAll(new RegExp("\\b" + fn + "\\((?:[^;()]|\\([^()]*\\))*?, \"([A-Za-z_ ]+)\"\\)", "g"))].map((m) => m[at || 1]))];
  for (const m of api.matchAll(/(?:new HttpErr\(\d{3}, |json\(\{ error: )(?:"([^"]+)"|`([^`]+)`)/g)) {
    if (m[1]) { put(m[1], "labels-api"); continue; }
    if (/^That is not a valid \$\{what\}/.test(m[2])) names("uuid").forEach((n) => put(m[2].replace("${what}", n), "labels-api"));
    else if (/^\$\{what\} must be an object/.test(m[2])) names("obj").forEach((n) => put(m[2].replace("${what}", n), "labels-api"));
    else if (/^\$\{what\} must be text of at most \$\{max\}/.test(m[2])) for (const x of api.matchAll(/\btextIn\([\w.]+, (\d+), "(\w+)"\)/g)) put(m[2].replace("${what}", x[2]).replace("${max}", x[1]), "labels-api");
    else if (/^Unknown action/.test(m[2])) put("Unknown action: {a}", "labels-api");
    else if (!/^database rejected/.test(m[2])) put(m[2], "labels-api: a sentence of a kind this check does not know");
  }
  for (const m of api.matchAll(/^const (?:MSG_\w+|NO_ACCESS|OPEN_FROM_PAGE) = "([^"]+)"/gm)) put(m[1], "labels-api");
  return { out, files };
}
// The sentences the page's own scripts say: what stands in tr("…"), in fault(n, "…") and under a name in capitals.
function said() {
  const out = new Map();
  for (const f of OWN) {
    const text = fs.readFileSync(path.join(SRC, f), "utf8");
    for (const m of text.matchAll(/\btr\(\s*(?:"((?:[^"\\]|\\.)+)"|'((?:[^'\\]|\\.)+)')/g)) out.set((m[1] || m[2]).replace(/\\(["'])/g, "$1"), f);
    for (const m of text.matchAll(/\bfault\(\s*\w+,\s*"((?:[^"\\]|\\.)+)"/g)) out.set(m[1], f);
    for (const m of text.matchAll(/^const [A-Z_]+ = "((?:[^"\\]|\\.)+[.…])";/gm)) out.set(m[1], f);
  }
  return out;
}
// What is read on the page, by eye or by a screen reader, once what comes from the data is taken out of it.
const DATA = () => [...new Set(mock.pieces.flatMap((p) => [p.brand, p.article, p.serial, p.name_ru, p.size, p.barcode]).concat(Object.values(mock.PASSCODES).map((u) => u.name), ["DELARDI", "Delardi"]).filter(Boolean))].sort((a, b) => b.length - a.length);
const latin = (page, data) => page.evaluate((data) => {
  const shown = (n) => n.getClientRects().length > 0, out = [];
  const take = (s, where) => { let t = String(s || ""); for (const d of data) t = t.split(d).join(" "); if (/[A-Za-z]/.test(t)) out.push(where + ": " + String(s).trim().slice(0, 80)); };
  const w = document.createTreeWalker(document.querySelector("#app"), NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && n.parentElement.localName !== "option" && shown(n.parentElement) && !n.parentElement.closest("svg")) take(n.textContent, "text");
  for (const n of document.querySelectorAll("#app option")) take(n.textContent, "option");
  for (const n of document.querySelectorAll("#app *")) for (const a of ["placeholder", "aria-label", "title", "label", "alt"]) if (n.hasAttribute(a) && (shown(n) || n.localName === "optgroup")) take(n.getAttribute(a), a);
  take(document.title.replace(/^Delardi /, ""), "title");
  return out;
}, data);

// The sizes of what is on the page now. One line for whatever is wrong.
const sizes = (page) => page.evaluate(() => {
  const out = [], drawn = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== "hidden"; };
  const name = (n) => n.localName + (n.id ? "#" + n.id : "") + (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\s+/).join(".") : "") + " \"" + (n.textContent || "").trim().slice(0, 24) + "\"";
  const vw = window.innerWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.push("a sideways scroll bar: " + document.documentElement.scrollWidth + " of " + vw);
  // controls: 44 px high; a tick box counts by its label
  for (const n of document.querySelectorAll("#app :is(button, select, input, a[href], summary)")) {
    if (!drawn(n)) continue;
    const box = n.type === "checkbox" ? n.closest("label") : n;
    if (!box) { out.push("a tick box without a label: " + name(n)); continue; }
    const r = box.getBoundingClientRect();
    if (r.height < 43.5) out.push(Math.round(r.height * 10) / 10 + " px high: " + name(n));
    if (r.width < 43.5) out.push(Math.round(r.width * 10) / 10 + " px wide: " + name(n));
    if (r.left < -0.5 || r.right > vw + 0.5) out.push("outside the window: " + name(n));
  }
  // text: 11 px at least, and nothing leaves its frame
  const frame = document.querySelector("#screen-labels").getBoundingClientRect();
  for (const n of document.querySelectorAll("#app *")) {
    if (!drawn(n) || n.closest(".sr-only, svg, .season-mark")) continue;
    const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (own && parseFloat(getComputedStyle(n).fontSize) < 11) out.push("text of " + getComputedStyle(n).fontSize + ": " + name(n));
    if (own && n.closest("#screen-labels")) { const r = n.getBoundingClientRect(); if (r.right > frame.right + 0.5 || r.left < frame.left - 0.5) out.push("leaves the frame: " + name(n)); }
    if (own && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== "visible" && getComputedStyle(n).textOverflow !== "ellipsis") out.push("cut off: " + name(n));
  }
  return out;
});
// The line with what is chosen: one row of at most 80 px at the bottom of the window, at the top of the page and at its end,
// and at the end the last of the list stands above it.
const bottom = (page) => page.evaluate(async () => {
  const bar = document.querySelector("#pick-bar"), out = [], vh = window.innerHeight;
  if (!bar) return ["no #pick-bar"];
  const kids = [...bar.querySelectorAll("#chosen-count, #chosen-clear, #to-print")].filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect());
  if (kids.some((k) => k.top >= Math.min(...kids.map((x) => x.bottom)) - 0.01)) out.push("not one row");
  if (bar.getBoundingClientRect().height > 80.01) out.push(bar.getBoundingClientRect().height + " px high");
  window.scrollTo(0, 0);
  if (Math.abs(bar.getBoundingClientRect().bottom - vh) > 0.5) out.push("not at the bottom of the window at the top of the page: " + bar.getBoundingClientRect().bottom + " of " + vh);
  window.scrollTo(0, document.documentElement.scrollHeight);
  await new Promise((r) => requestAnimationFrame(r));
  if (Math.abs(bar.getBoundingClientRect().bottom - vh) > 0.5) out.push("not at the bottom of the window at the end of the page");
  const last = Math.max(...[...document.querySelectorAll("main *")].filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect().bottom));
  if (last > bar.getBoundingClientRect().top + 0.5) out.push("the last of the page ends at " + Math.round(last) + ", under the bar (" + Math.round(bar.getBoundingClientRect().top) + ")");
  if (bar.getBoundingClientRect().top - document.querySelector(".kit-top").getBoundingClientRect().bottom < 48) out.push("less than a row left between the top bar and the bottom bar");
  if (bar.closest("main")) out.push("the bar is inside main");
  window.scrollTo(0, 0);
  return out;
});

module.exports = async (run, browser) => {
  await run("russian", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide, { lang: "ru" });
    const mine = await page.evaluate(() => Object.values(RU).filter((v) => /(Сохраня|сохраня|Загружа|Обновля|Добавля|Проверя|Отправля)ю[ …]/.test(v)));
    check("ru: what the page is doing is said as in the other tools (Загружаем…)", mine.length === 0 && (await page.evaluate(() => tr("Loading…"))) === "Загружаем…", mine);
    // the sentences of the page's own scripts
    const own = said();
    check("words: the page's scripts were read", own.size >= 35 && own.has("No tag yet") && own.has("Could not load the list.") && own.has("The server did not answer. Try again."), [own.size, [...own.keys()]]);
    const noRu = await page.evaluate((list) => list.filter((s) => !Object.prototype.hasOwnProperty.call(RU, s) || !/[а-яё]/i.test(RU[s])), [...own.keys()]);
    check("words: every English sentence of the page has its Russian one", noRu.length === 0, noRu.map((s) => s + " (" + own.get(s) + ")"));
    check("words: a number of pieces in both languages, with the three Russian forms", await page.evaluate(() => { const was = LANG; LANG = "ru"; const ru = [1, 2, 5, 11, 21, 22, 25, 112].map((n) => pl(n, "piece")).join(); LANG = "en"; const en = [1, 2, 21].map((n) => pl(n, "piece")).join(); LANG = was;
      return ru === "1 изделие,2 изделия,5 изделий,11 изделий,21 изделие,22 изделия,25 изделий,112 изделий" && en === "1 piece,2 pieces,21 pieces"; }));
    check("words: each layout has its name in both languages", await page.evaluate(() => LAYOUTS.length === 2 && LAYOUTS.every((l) => /[A-Za-z]/.test(l.name.en) && /[а-яё]/i.test(l.name.ru))));
    // what the service can refuse with
    const { out, files } = refusals();
    check("words: the service and the database functions it calls were read", files.join() === "lbl_start.sql,lbl_list.sql,lbl_record.sql,lbl_me.sql,lbl_rows.sql" && out.size >= 18 && out.has("A batch takes 1 to 500 tags.") && out.has("A read takes 1 to 500 pieces.") && out.has("That is not a valid piece reference.")
      && out.has("q must be text of at most 80 characters.") && out.has("filter must be an object.") && out.has("This account does not have access to Labels.") && ![...out.values()].some((w) => /does not know/.test(w)), [files, out.size, [...out.entries()]]);
    const none = await page.evaluate((list) => list.filter((s) => (tr(s) === s && !(s === "Unknown action: {a}" && fault(400, "Unknown action: zz").say() !== "Unknown action: zz")) || !/[а-яё]/i.test(fault(400, s).say())), [...out.keys()]);
    check("words: every refusal has Russian words", none.length === 0, none.map((s) => s + " (" + out.get(s) + ")"));
    check("words: a refusal that names what was asked for keeps the name", await page.evaluate(() => fault(400, "Unknown action: {a}", { a: "zz" }).say() === "Сервис не знает такого действия: zz"));
    net.list = [{ say: [400, "Unknown action: zz"] }];
    await page.click('#which [data-which="all"]'); await still(page);
    check("words: and says it so on the page", (await words(page, "#list-err p:nth-child(2)")) === "Сервис не знает такого действия: zz", await words(page, "#list-err"));
    net.list = [{ say: [418, ""] }];
    await page.click("#list-err .btn"); await still(page);
    check("words: a refusal without words gives its number", (await words(page, "#list-err p:nth-child(2)")) === "Запрос не выполнен (418)", await words(page, "#list-err"));
    // what is read on the page in Russian, state by state: nothing is left in English but what the data holds
    const data = DATA();
    check("ru: the list failed: no English left", (await latin(page, data)).length === 0, await latin(page, data));
    await page.click("#list-err .btn"); await still(page);
    await page.click("#pieces thead .c-pick label");
    check("ru: the list of all in store, all chosen: no English left", (await rowsOf(page)).length === 31 && (await latin(page, data)).length === 0, await latin(page, data));
    await page.fill("#q", "zzzz"); await still(page);
    await page.selectOption("#brand", "Zz Other"); await still(page);
    check("ru: nothing found: no English left", !!(await page.$("#list-empty")) && (await latin(page, data.concat("zzzz"))).length === 0, await latin(page, data.concat("zzzz")));
    check("ru: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset(); mock.upTo(612);
    const many = await setup(browser, wide, { lang: "ru", keep: true });
    check("ru: more than 500: no English left", !!(await many.page.$("#list-cap")) && (await latin(many.page, DATA())).length === 0, await latin(many.page, DATA()));
    await many.ctx.close();
    mock.reset();
    const f = await setup(browser, wide, { lang: "ru", login: false }); mock.failNext = "start";
    await require("./lib").login(f.page); await f.page.waitForSelector("#start-err");
    check("ru: the start failed: no English left", (await latin(f.page, DATA())).length === 0, await latin(f.page, DATA()));
    await f.ctx.close();
    // the other way round: the check itself sees English where there is some
    const en = await setup(browser, wide);
    check("ru: (the check finds English on the English page)", (await latin(en.page, DATA())).length > 20);
    await en.ctx.close();
  });

  // Both languages at 360, 768 and 1280 px, in each state of the list.
  await run("sizes", async () => {
    const STATES = [
      ["the list", async () => {}],
      ["all in store, some chosen", async (page) => { await page.click('#which [data-which="all"]'); await still(page); await page.click("#pieces thead .c-pick label"); }],
      ["nothing found", async (page) => { await page.selectOption("#brand", "Zz Other"); await still(page); await page.fill("#q", "ZZ-НичегоТакогоЗдесьНетСовсем-0123456789-ABCDEFGHIJ-0987654321"); await still(page); }],
      ["the list failed", async (page) => { mock.failNext = "list"; await page.click('#which [data-which="price_changed"]'); await still(page); }],
    ];
    for (const lang of ["en", "ru"]) for (const w of [360, 768, 1280]) {
      for (const [name, go] of STATES) {
        const { ctx, page, errors } = await setup(browser, { width: w, height: w === 1280 ? 800 : w === 768 ? 1024 : 740 }, { lang });
        await go(page);
        const bad = await sizes(page);
        check(`sizes: ${lang} ${w} px, ${name}: no sideways scroll bar, controls of 44 px, no text under 11 px, nothing outside its frame`, bad.length === 0 && (await noHScroll(page)), bad.slice(0, 8));
        const bar = await bottom(page);
        check(`sizes: ${lang} ${w} px, ${name}: what is chosen stands in one row of at most 80 px at the bottom of the window, over nothing of the list`, bar.length === 0, bar);
        if (name !== "nothing found") await shot(page, `w-${lang}-${w}-${name.replace(/\W+/g, "-")}`, true);
        check(`sizes: ${lang} ${w} px, ${name}: no script errors`, name === "the list failed" ? errors.every((e) => /500/.test(e)) : errors.length === 0, errors);
        await ctx.close();
      }
    }
    // the longest of everything in one piece, with a printed tag, at each width and at the two where the list changes its shape
    for (const lang of ["en", "ru"]) for (const w of [360, 768, 1199, 1200, 1280]) {
      mock.reset();
      const LONG = "Zz Очень Длинное Название Бренда Maison & Fils";
      for (let i = 0; i < 3; i++) mock.print(mock.mk({ brand: LONG, arrived: "2026-12-27", serial: mock.SERIAL_28, article: "ZZ-ОченьДлинныйАртикулБезПробелов-0123456789", name_ru: mock.NAME_110, price_uzs: 1250000000 + i, state: "reserved", size: "52" }), i ? {} : { price_uzs: 1 });
      const { ctx, page } = await setup(browser, { width: w, height: 800 }, { lang, keep: true });
      await page.click('#which [data-which="all"]'); await still(page);
      await page.click("#pieces thead .c-pick label");
      const bad = await sizes(page);
      check(`sizes: ${lang} ${w} px, the longest brand, article, serial, name and price in one piece: nothing outside its frame or the window`, bad.length === 0 && (await noHScroll(page)) && (await rowsOf(page)).length === 34, bad.slice(0, 8));
      const table = await page.$eval("#pieces", (t) => getComputedStyle(t).display === "table");
      check(`sizes: ${lang} ${w} px: the list is ${w >= 1200 ? "a table" : "blocks of lines"}`, table === (w >= 1200), table);
      await shot(page, `w-${lang}-${w}-long`, true);
      await ctx.close();
    }
    mock.reset();
  });

  // With the keyboard: every control of the page that Tab reaches is scrolled clear of the top bar and of the line of what is
  // chosen (the shared bottom-bar check walks the same way).
  await run("keyboard", async () => {
    for (const [w, h] of [[1280, 800], [768, 1024], [360, 740]]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h });
      await page.click('#which [data-which="all"]'); await still(page);
      await page.click('#pieces tbody tr[data-id] .c-pick label');
      await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); const m = document.querySelector("main"), s = document.createElement("div"); s.tabIndex = -1; s.id = "walk-start"; m.before(s); s.focus(); });
      const hidden = []; let reached = 0, left = false;
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab");
        const r = await page.evaluate(() => { const a = document.activeElement, m = document.querySelector("main"); if (!a || a === document.body || !m.contains(a)) return null;
          const k = a.getBoundingClientRect(), t = document.querySelector(".kit-top").getBoundingClientRect();
          return { d: a.localName + (a.id ? "#" + a.id : ""), top: k.top, bottom: k.bottom, pt: t.top <= 0.5 && t.bottom > 0 ? t.bottom : 0, bt: document.querySelector("#pick-bar").getBoundingClientRect().top }; });
        if (!r) { left = true; break; }
        reached++;
        if (r.bottom > r.bt + 0.5 || r.top < r.pt - 0.5) hidden.push(`Tab ${i + 1}: ${r.d} at ${Math.round(r.top)}..${Math.round(r.bottom)}, seen ${Math.round(r.pt)}..${Math.round(r.bt)}`);
      }
      // 2 layouts, 3 buttons, 2 lists, the search, the head's box and 31 tick boxes
      check(`keyboard: ${w} px: Tab walks the 40 controls of the page, each one seen between the top bar and the line of what is chosen`, hidden.length === 0 && reached === 40 && left, [reached, left, hidden.slice(0, 5)]);
      const y = await page.evaluate(() => window.scrollY);
      const next = [await page.evaluate(() => document.activeElement.id)];
      await page.keyboard.press("Tab");
      next.push(await page.evaluate(() => document.activeElement.id), (await page.evaluate(() => window.scrollY)) === y);
      check(`keyboard: ${w} px: after the list comes the line of what is chosen (Clear, then Preview and print), and reaching it does not move the page`, next.join() === "chosen-clear,to-print,true", next);
      // back up the page from its end: no control is left under the top bar, where that stays
      const under = [];
      for (let i = 0; i < 41; i++) {
        await page.keyboard.press("Shift+Tab");
        const r = await page.evaluate(() => { const a = document.activeElement, k = a.getBoundingClientRect(), t = document.querySelector(".kit-top").getBoundingClientRect();
          return { d: a.localName + (a.id ? "#" + a.id : ""), main: !!a.closest("main"), top: k.top, bottom: k.bottom, pt: t.top <= 0.5 && t.bottom > 0 ? t.bottom : 0, bt: document.querySelector("#pick-bar").getBoundingClientRect().top }; });
        if (r.main && (r.bottom > r.bt + 0.5 || r.top < r.pt - 0.5)) under.push(`Shift+Tab ${i + 1}: ${r.d} at ${Math.round(r.top)}..${Math.round(r.bottom)}, seen ${Math.round(r.pt)}..${Math.round(r.bt)}`);
      }
      check(`keyboard: ${w} px: walking back up to the first control, none is left under the top bar`, under.length === 0 && (await page.evaluate(() => document.activeElement.getAttribute("data-layout"))) === "tag_58x31", under.slice(0, 5));
      check(`keyboard: ${w} px: no script errors`, errors.length === 0, errors);
      await ctx.close();
    }
  });

  // The narrow list: under 1200 px a piece is a block of lines, and everything of it is still read.
  await run("narrow", async () => {
    for (const w of [360, 768]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: 900 });
      await page.click('#which [data-which="all"]'); await still(page);
      const r = (await rowsOf(page))[0];
      check(`narrow: ${w} px: a piece still reads everything of it`, r.brand === "Zz Brand" && r.article === "ZZ-A-0001" && r.serial === "ZZ.LBL.0001" && r.price === "115 171 875" && r.arrived === "24 Dec 2026" && r.state === "In stock" && r.tag === "No tag yet", r);
      check(`narrow: ${w} px: every part of a piece is drawn, inside the window`, await page.$$eval("#pieces tbody tr[data-id]:first-child td", (tds, w) => tds.every((td) => { const b = td.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.left >= 0 && b.right <= w; }), w));
      check(`narrow: ${w} px: the price says its unit and the arrival its name, which the head no longer does`, await page.$eval("#pieces tbody tr[data-id] .c-price", (td) => /so'm/.test(getComputedStyle(td, "::after").content))
        && (await page.$eval("#pieces tbody tr[data-id] .c-arrived", (td) => /Arrived/.test(getComputedStyle(td, "::before").content))));
      check(`narrow: ${w} px: the head's tick box is there with its words`, await page.$eval("#pieces thead .c-pick label", (l) => l.getBoundingClientRect().height >= 44 && /All shown/.test(l.textContent) && l.querySelector(".pick-word").getClientRects().length > 0));
      await page.click("#pieces thead .c-pick label");
      check(`narrow: ${w} px: and ticks all shown`, (await words(page, "#chosen-count")) === "31 chosen" && (await rowsOf(page)).every((x) => x.picked));
      check(`narrow: ${w} px: no script errors`, errors.length === 0, errors);
      await ctx.close();
    }
  });

  // On paper the list is a table on A4 without the bar, the filters and what chooses (the tags' own paper comes with the preview).
  await run("paper", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await page.click('#which [data-which="all"]'); await still(page);
    await page.click("#pieces thead .c-pick label");
    await page.emulateMedia({ media: "print" });
    const gone = await page.evaluate(() => ["header.kit-head", ".filters", "#pick-bar", "#layout", "#pieces .c-pick", ".season-mark"].filter((s) => [...document.querySelectorAll(s)].some((n) => n.getClientRects().length)));
    check("paper: the bar, the filters, the layout, the tick boxes and the line of what is chosen are not printed", gone.length === 0, gone);
    check("paper: the list is a table with its head, whatever the width of the window", await page.evaluate(() => getComputedStyle(document.querySelector("#pieces")).display === "table" && getComputedStyle(document.querySelector("#pieces thead")).display === "table-header-group"
      && getComputedStyle(document.querySelector("#pieces tbody tr")).display === "table-row" && [...document.querySelectorAll("#pieces thead th:not(.c-pick)")].every((th) => th.getClientRects().length > 0)));
    check("paper: the title, the number found and the 31 pieces are", (await words(page, "main h1.title")) === "Tags" && (await page.$eval("#found", (n) => n.getClientRects().length > 0 && n.textContent === "31 pieces")) && (await rowsOf(page)).length === 31);
    check("paper: a tag's state is read on white paper", await page.$$eval("#pieces .c-tag .tag", (ts) => ts.every((t) => getComputedStyle(t).backgroundColor === "rgb(255, 255, 255)" && getComputedStyle(t).color !== "rgb(255, 255, 255)")));
    check("paper: an A4 sheet", /@page\s*\{\s*size:\s*A4;/.test(BUILT));
    check("paper: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};
