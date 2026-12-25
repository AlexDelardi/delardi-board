// Devices: names, Forget, this device, failures, the layout, paper. (Run by qa/test.js.)
const { mock, CF, yes, no, cfInfo, check, setup, callsOf, toastText, go, cell } = require("./lib");

module.exports = async (run, browser) => {
  await run("devices", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#tab-devices");
    await page.waitForSelector("#devices");
    check("devices: reached from the tabs, with its own address", (await page.getAttribute("#tab-devices", "aria-current")) === "page" && (await page.evaluate(() => location.hash)) === "#/devices" && (await page.textContent(".screen .title")) === "Devices");
    check("devices: the columns", JSON.stringify(await page.$$eval("#devices thead th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Name", "What the browser says", "First signed in by", "People", "First seen", "Last used", "Forget"]));
    const row = (id) => `#devices tr[data-id="${id}"]`;
    const r11 = await page.textContent(row(11));
    check("devices: a row says name, label, first signed in by, people, first seen and last used in the page's date format", /Counter iPad/.test(r11) && /Safari on iPad/.test(r11) && /Zz Tessa Boss/.test(r11) && /Zz Tessa Boss, Zz Rita Rep/.test(r11) && /10 Feb 2031/.test(r11) && /3 Mar 2031/.test(r11), r11);
    check("devices: no name shows a quiet mark; no creator and no people show dashes", /Not named/.test(await page.textContent(row(12) + " .dev-name")) && (await page.textContent(row(13) + " td:nth-child(3)")) === "—" && (await page.textContent(row(13) + " td:nth-child(4)")) === "—");
    check("devices: in the order the database gave", JSON.stringify(await page.$$eval("#devices tbody tr", (rs) => rs.map((r) => r.dataset.id))) === JSON.stringify(["11", "12", "13"]));
    // rename: click, type, Enter
    await page.click(row(12) + " .dev-name");
    check("devices rename: a click opens a field with the current name", await page.isVisible(row(12) + " input.dev-input") && (await page.inputValue(row(12) + " input.dev-input")) === "");
    await page.fill(row(12) + " input.dev-input", "Reception PC");
    await page.press(row(12) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /Reception PC/.test(document.querySelector('#devices tr[data-id="12"]').textContent));
    await page.waitForFunction(() => true); await page.waitForTimeout(200);
    const rn = callsOf("device_rename").slice(-1)[0];
    check("devices rename: Enter saves, sending id and name, and the list is read again", rn.id === 12 && rn.name === "Reception PC" && callsOf("devices").length >= 2 && mock.devices.find((d) => d.id === 12).name === "Reception PC");
    // Escape cancels
    const before = callsOf("device_rename").length;
    await page.click(row(12) + " .dev-edit");
    await page.fill(row(12) + " input.dev-input", "Nope");
    await page.press(row(12) + " input.dev-input", "Escape");
    check("devices rename: Escape cancels and sends nothing", callsOf("device_rename").length === before && !(await page.$(row(12) + " input.dev-input")) && /Reception PC/.test(await page.textContent(row(12))));
    // leaving the field saves nothing and loses nothing; Save saves
    await page.click(row(13) + " .dev-edit");
    await page.fill(row(13) + " input.dev-input", "Stockroom Mac");
    await page.click("h1.title"); await page.waitForTimeout(150);
    check("devices rename: leaving the field saves nothing and loses nothing", callsOf("device_rename").length === before && mock.devices.find((d) => d.id === 13).name === "Back office" && (await page.inputValue(row(13) + " input.dev-input")) === "Stockroom Mac");
    await page.click(row(13) + " .dev-save");
    await page.waitForFunction(() => /Stockroom Mac/.test(document.querySelector('#devices tr[data-id="13"]').textContent));
    await page.waitForSelector(row(13) + " .dev-edit:not(:disabled)");
    check("devices rename: Save saves", callsOf("device_rename").length === before + 1 && mock.devices.find((d) => d.id === 13).name === "Stockroom Mac");
    // unchanged: Save closes the field and sends nothing
    const b2 = callsOf("device_rename").length;
    await page.click(row(13) + " .dev-name"); await page.click(row(13) + " .dev-save"); await page.waitForTimeout(120);
    check("devices rename: Save with nothing changed sends nothing", callsOf("device_rename").length === b2 && !(await page.$(row(13) + " input.dev-input")));
    // empty clears to the label
    await page.click(row(11) + " .dev-name");
    await page.fill(row(11) + " input.dev-input", "");
    await page.press(row(11) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /Not named/.test((document.querySelector('#devices tr[data-id="11"] .dev-name') || {}).textContent));
    check("devices rename: an empty name is sent and clears it", callsOf("device_rename").slice(-1)[0].name === "" && mock.devices.find((d) => d.id === 11).name === null);
    await page.waitForTimeout(300);   // the list read that follows a rename
    // a refusal
    mock.devices.splice(mock.devices.findIndex((d) => d.id === 13), 1);
    await page.click(row(13) + " .dev-name");
    await page.fill(row(13) + " input.dev-input", "Late");
    await page.press(row(13) + " input.dev-input", "Enter");
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    await page.waitForFunction(() => !document.querySelector('#devices tr[data-id="13"]'));
    check("devices rename: a refusal is shown as the page's ordinary error and the list is read again", /not on the list/.test(await toastText(page)) && !(await page.$(row(13))));
    // markup in a name is text
    await page.click(row(12) + " .dev-name");
    await page.fill(row(12) + " input.dev-input", "<img src=x onerror=window.__xss=1>");
    await page.press(row(12) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /img src/.test((document.querySelector('#devices tr[data-id="12"] .dev-name') || {}).textContent));
    await page.waitForTimeout(150);
    check("devices: a name that looks like markup is shown as text and runs nothing", (await page.textContent(row(12) + " .dev-name")) === "<img src=x onerror=window.__xss=1>" && (await page.$$(row(12) + " img")).length === 0 && !(await page.evaluate(() => window.__xss)));
    // forget: cancel, then confirm
    const f0 = callsOf("device_forget").length;
    await page.click(row(11) + " .dev-forget");
    const fg = await cfInfo(page);
    check("devices forget: the kit's confirm, Forget on a danger button, Cancel focused, no list", fg.ok === "Forget" && fg.danger && fg.focus && fg.rows.length === 0, fg);
    check("devices forget: a question names the device by its label when it has no name, and says what happens", /^Forget Safari on iPad \(#11\)\?/.test(await page.textContent(".kit-confirm .kit-dlg-title")) && /Its next sign-in will count as a new device\./.test(await page.textContent(CF)), await page.textContent(CF));
    await no(page);
    check("devices forget: Cancel sends nothing and the row stays", callsOf("device_forget").length === f0 && !!(await page.$(row(11))));
    await page.click(row(12) + " .dev-forget");
    await page.waitForSelector(CF);
    check("devices forget: a device with a name is named by it, as text", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Forget <img src=x onerror=window.__xss=1> (#12)?" && (await page.$$(CF + " img")).length === 0);
    await yes(page);
    await page.waitForFunction(() => !document.querySelector('#devices tr[data-id="12"]'));
    check("devices forget: Yes sends the id and the list is read again", callsOf("device_forget").slice(-1)[0].id === 12 && !mock.devices.some((d) => d.id === 12));
    for (const id of [11]) { await page.click(row(id) + " .dev-forget"); await yes(page); await page.waitForFunction((i) => !document.querySelector('#devices tr[data-id="' + i + '"]'), id); }
    check("devices: an empty list says so", (await page.textContent("#devices-empty")) === "No remembered devices yet. A device appears here after its next sign-in." && !(await page.$("#devices")));
    check("devices: no script errors and nothing foreign", errors.length === 0 && foreign.length === 0, [errors, foreign]);
    await ctx.close();
  });

  await run("device numbers and pause kinds", async () => {
    // a pause notice names the device by its number; the Devices row and the Forget question show the same number
    mock.reset();
    mock.notices.unshift({ id: 901, created_at: "2031-03-03T06:00:00Z", kind: "signin_pause_device", body: "5 wrong passcodes on one remembered device (#12); that device is paused for 15 minutes.", ip: null, person: null, read: false });
    mock.notices.unshift({ id: 902, created_at: "2031-03-03T06:01:00Z", kind: "signin_pause_person", body: "40 wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.", ip: "198.51.100.7", person: "Zz Lena Lead", read: false });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices");
    const body = await page.textContent('#notices > li[data-id="901"]');
    const num = (body.match(/\(#(\d+)\)/) || [])[1];
    check("numbers: the pause notice carries a device number", num === "12", body);
    check("kinds: the across-devices pause has its own words", /Sign-in paused \(one person's new devices\)/.test(await page.textContent('#notices > li[data-id="902"] .ntc-kind')) && /Sign-in paused \(one device\)/.test(await page.textContent('#notices > li[data-id="901"] .ntc-kind')));
    await page.selectOption("#n-kind", "signin_pause_person");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 1);
    check("kinds: the filter asks for the across-devices kind on its own", callsOf("notices").slice(-1)[0].kind === "signin_pause_person" && !!(await page.$('#notices > li[data-id="902"]')));
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    check("numbers: the matching Devices row shows #" + num, (await page.textContent('#devices tr[data-id="' + num + '"] .dev-num')) === "#" + num
      && JSON.stringify(await page.$$eval("#devices tbody .dev-num", (xs) => xs.map((x) => x.textContent))) === JSON.stringify(["#11", "#12", "#13"]));
    await page.click('#devices tr[data-id="12"] .dev-forget');
    await page.waitForSelector(CF);
    check("numbers: the Forget question names the number too", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Forget Chrome on Windows (#12)?", await page.textContent(".kit-confirm .kit-dlg-title"));
    await no(page);
    check("numbers: no script errors", errors.length === 0, errors);
    await ctx.close();
    const ru = await setup(browser, { width: 1280, height: 800 }, { keep: true, lang: "ru", hash: "#/devices" });
    await ru.page.waitForSelector("#devices");
    check("numbers (Russian): the row shows the number", (await ru.page.textContent('#devices tr[data-id="12"] .dev-num')) === "#12");
    await ru.page.click('#devices tr[data-id="12"] .dev-forget');
    await ru.page.waitForSelector(CF);
    check("numbers (Russian): the Forget question names the number", (await ru.page.textContent(".kit-confirm .kit-dlg-title")) === "Забыть: Chrome on Windows (#12)?", await ru.page.textContent(".kit-confirm .kit-dlg-title"));
    await no(ru.page);
    await go(ru.page, "#/notices"); await ru.page.waitForSelector("#notices");
    check("kinds (Russian): the across-devices pause in Russian", /Вход приостановлен \(новые устройства одного сотрудника\)/.test(await ru.page.textContent('#notices > li[data-id="902"] .ntc-kind')));
    await ru.ctx.close();
  });

  await run("devices failing", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/devices" });
    await page.waitForSelector("#devices");
    mock.failNext = "device_forget";
    await page.click('#devices tr[data-id="11"] .dev-forget'); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    check("devices forget: a failure says so and the row stays", /Something went wrong/.test(await toastText(page)) && !!(await page.$('#devices tr[data-id="11"]')));
    await ctx.close();
    mock.reset(); mock.failNext = "devices";
    const p2 = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/devices" });
    await p2.page.waitForSelector("#devices-err");
    check("devices: a list that cannot be read says so, with Try again", /Something went wrong/.test(await p2.page.textContent("#devices-err")));
    await p2.page.click("#devices-err button");
    await p2.page.waitForSelector("#devices");
    check("devices: Try again reads it", (await p2.page.$$("#devices tbody tr")).length === 3);
    await p2.ctx.close();
  });

  // The review's A14: a tap elsewhere never saves a half-typed name. Another row's Edit, Forget and "Refresh" ask; every other way
  // out is in unsaved.js.
  await run("rename: ways out", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { hash: "#/devices", touch: true });
    await page.waitForSelector("#devices");
    const row = (id) => `#devices tr[data-id="${id}"]`, sent = () => callsOf("device_rename").length + callsOf("device_forget").length;
    const typed = () => page.inputValue(row(12) + " #dev-input"), asks = async () => /^Leave without saving\?/.test((await cfInfo(page)).title);
    await page.tap(row(12) + " .dev-edit");
    check("ways out: Edit opens the field with Save and Cancel, and the caret is in it", await page.evaluate(() => document.activeElement.id === "dev-input") && JSON.stringify(await page.$$eval(row(12) + " .dev-do button", (xs) => xs.map((x) => x.textContent))) === JSON.stringify(["Save", "Cancel"]));
    await page.fill("#dev-input", "Zz half");
    await page.tap(row(11) + " .dev-edit");
    check("ways out: Edit of another row asks", await asks());
    await no(page);
    check("ways out: Stay keeps the field and what was typed", (await typed()) === "Zz half" && !(await page.$(row(11) + " input")));
    await page.tap(row(11) + " .dev-forget");
    check("ways out: Forget of another row asks about the typing first", await asks());
    await no(page);
    check("ways out: Stay again, and nothing was asked about forgetting", (await typed()) === "Zz half" && !(await page.$(CF)));
    const reads = callsOf("devices").length;
    await page.tap("#refresh");
    check("ways out: Refresh asks", await asks());
    await no(page);
    check("ways out: Stay: nothing was read again", callsOf("devices").length === reads && (await typed()) === "Zz half");
    await page.tap(row(11) + " .dev-forget"); await asks(); await yes(page);
    await page.waitForFunction(() => /^Forget/.test((document.querySelector(".kit-confirm .kit-dlg-title") || {}).textContent || ""));
    check("ways out: Leave drops the name, then Forget asks its own question", /^Forget Counter iPad \(#11\)\?/.test((await cfInfo(page)).title) && !(await page.$("#dev-input")));
    await no(page);
    await page.tap(row(12) + " .dev-edit"); await page.fill("#dev-input", "Zz half"); await page.tap("#refresh"); await yes(page);
    await page.waitForFunction((n) => !S.devices.busy && !document.querySelector("#dev-input"), reads);
    check("ways out: Leave on Refresh drops the name and reads again", callsOf("devices").length > reads);
    await page.tap(row(12) + " .dev-edit"); await page.fill("#dev-input", "Zz half"); await page.tap(row(12) + " .dev-cancel");
    check("ways out: Cancel drops it without a question, and the keyboard goes on at Edit", !(await page.$("#dev-input")) && !(await page.$(CF)) && await page.evaluate(() => document.activeElement.matches('[data-id="12"] .dev-edit')));
    check("ways out: nothing was saved or forgotten on the way", sent() === 0, sent());
    // a refused rename while the next one is typed: the name on file stands there again, and the typing stays
    mock.delay.device_rename = 300; mock.failNext = "device_rename";
    await page.tap(row(11) + " .dev-edit"); await page.fill("#dev-input", "Front iPad"); await page.press("#dev-input", "Enter");
    await page.tap(row(12) + " .dev-edit"); await page.fill("#dev-input", "Zz next");
    await page.waitForFunction(() => document.querySelector("#toast-stay")); await page.waitForFunction(() => !S.devices.busy && !Object.keys(S.saves).length);
    check("ways out: a refused rename never leaves its name on the screen, and the next one goes on", (await page.textContent(row(11) + " .dev-name")) === "Counter iPad" && !(await page.evaluate(() => [...document.querySelectorAll("#devices input")].some((i) => i.value === "Front iPad"))) && (await typed()) === "Zz next");
    check("ways out: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("this device", async () => {
    const row = (id) => `#devices tr[data-id="${id}"]`;
    const open = async (marker, o = {}) => {
      if (!o.keep) mock.reset();
      const r = await setup(browser, { width: 1280, height: 800 }, { keep: true, ...o });
      if (marker) await r.page.evaluate((m) => localStorage.setItem("delardi_device", m), marker);
      await go(r.page, "#/devices"); await r.page.waitForSelector("#devices"); await r.page.waitForTimeout(150);
      return r;
    };
    const tags = (page) => page.$$eval("#devices tbody tr", (rs) => rs.filter((r) => /This device|Это устройство/.test(r.textContent)).map((r) => r.dataset.id).join());
    const a = await open(mock.MARKER);
    check("this device: its row alone says so, under the name", (await tags(a.page)) === "11" && (await a.page.textContent(row(11) + " .dev-here .tag.info")) === "This device");
    check("this device: asked once, with the marker, and only there", callsOf("this_device").length === 1 && callsOf("this_device")[0].marker === mock.MARKER && !mock.calls.some((c) => c.action !== "this_device" && JSON.stringify(c).includes(mock.MARKER)));
    check("this device: the marker is not on the page, in the address or in the page's state", !(await a.page.evaluate((m) => document.documentElement.outerHTML.includes(m) || location.href.includes(m) || JSON.stringify([S.devices, Object.keys(sessionStorage).map((k) => sessionStorage[k])]).includes(m), mock.MARKER)));
    await a.page.click("#refresh"); await a.page.waitForFunction(() => !S.devices.busy); await a.page.waitForTimeout(80);
    check("this device: a new reading keeps it and does not ask again", (await tags(a.page)) === "11" && callsOf("this_device").length === 1);
    await a.page.click(row(11) + " .dev-forget");
    check("this device: Forget says that it is in use now", /You are using it now\. Its next sign-in will count as a new device\./.test((await cfInfo(a.page)).text));
    await no(a.page); await a.page.click(row(12) + " .dev-forget");
    check("this device: Forget of another one does not", !/You are using it now/.test((await cfInfo(a.page)).text));
    await no(a.page);
    check("this device: no script errors, nothing in the console", a.errors.length === 0, a.errors.length);
    await a.ctx.close();
    for (const [what, marker, prep, asked] of [["no marker", null, () => {}, 0], ["a marker that is none", "xyz", () => {}, 0], ["a browser nobody remembers", "f".repeat(64), () => {}, 1], ["the service from before", mock.MARKER, () => { mock.old = true; }, 1]]) {
      mock.reset(); prep();
      const r = await open(marker, { keep: true });
      check("this device: " + what + ": no tag and nothing said", (await tags(r.page)) === "" && callsOf("this_device").length === asked && !(await r.page.evaluate(() => document.querySelector("#toast").classList.contains("show"))) && !(await r.page.$("[role=alert]")) && r.errors.length === 0, callsOf("this_device").length);
      await r.ctx.close();
    }
    mock.reset(); mock.failNext = "this_device";
    const f = await open(mock.MARKER, { keep: true, lang: "ru" });
    await f.page.click("#refresh"); await f.page.waitForSelector(row(11) + " .dev-here");
    check("this device: an error is not said, and the next reading asks again (Russian)", (await f.page.textContent(row(11) + " .dev-here")) === "Это устройство");
    await f.ctx.close();
  });

  // A table in a frame of more than 1000 px, a block for each below; nothing sideways, no cut word, a name never squeezed.
  await run("devices layout", async () => {
    const SPACED = "Zz counter tablet by the fitting room1", SOLID = "ZzAAAAAAAAAABBBBBBBBBBCCCCCCCCCCDDDDDDDD";
    const PEOPLE = ["Zz Person One", "Zz Person Two", "Zz Person Three", "Zz Person Four", "Zz Person Five", "Zz Person Six", "Zz Person Seven", "Zz Person Eight"];
    for (const lang of ["en", "ru"]) {
      mock.reset();
      mock.devices[0].name = "Neo 16"; mock.devices[1].name = SPACED; mock.devices[2].name = SOLID; mock.devices[2].people = PEOPLE;
      mock.devices.push({ ...mock.devices[1], id: 1014, name: null });
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { lang, keep: true, touch: true });
      await page.evaluate((m) => localStorage.setItem("delardi_device", m), mock.MARKER);
      await go(page, "#/devices"); await page.waitForSelector("#devices .dev-here");
      const bad = [], folds = {};
      for (const edit of [false, true]) {
        if (edit) await page.click('#devices tr[data-id="13"] .dev-edit');
        for (const w of [360, 390, 600, 720, 768, 820, 1024, 1090, 1091, 1100, 1180, 1280, 1440, 1850]) {
          await page.setViewportSize({ width: w, height: 900 });
          const g = await page.evaluate(() => {
            const out = [], t = document.querySelector("#devices"), frame = t.closest(".frame"), fr = frame.getBoundingClientRect(), cs = getComputedStyle(frame), box = (n) => n.getBoundingClientRect();
            const inner = frame.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
            if (document.documentElement.scrollWidth > innerWidth) out.push("page slides");
            if (t.scrollWidth > frame.clientWidth || box(t).right > fr.right) out.push("table wider than its frame");
            for (const n of t.querySelectorAll("*")) { const r = box(n); if (r.width > 1 && (r.right > fr.right + 1 || r.left < fr.left - 1)) { out.push("outside: " + n.className); break; } }
            for (const n of t.querySelectorAll("button, input")) { const r = box(n); if (r.height < 43.5 || r.width < 43.5) out.push("small: " + n.className); }
            // no word is cut, but a name of 40 letters without a space
            const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), range = document.createRange();
            for (let n; (n = walk.nextNode());) {
              if (!box(n.parentElement).width || n.parentElement.closest(".sr-only")) continue;
              for (const m of n.data.matchAll(/\S+/g)) { if (m[0].length > 30) continue; range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push("cut: " + m[0]); }
            }
            for (const r of t.querySelectorAll("tbody tr")) {
              const num = r.querySelector(".dev-num"), name = r.querySelector(".dev-name, .dev-input"), a = box(num), b = box(name), kids = [...r.children].filter((x) => box(x).width);
              if (a.right > b.left + 1 || a.bottom < b.top || a.top > b.bottom) out.push("the number is not beside the name: " + r.dataset.id);
              if (b.width < 120 && name.scrollWidth > name.clientWidth + 1 || b.height > 100) out.push("a squeezed name: " + Math.round(b.width) + " x " + Math.round(b.height));
              for (let i = 1; i < kids.length; i++) if (kids.slice(0, i).some((k) => { const x = box(k), y = box(kids[i]); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; })) out.push("cells over each other");
              const f = box(r.querySelector(".dev-forget")), others = kids.slice(0, -1);
              if (getComputedStyle(r).display === "grid" && others.some((k) => box(k).bottom > f.top + 1)) out.push("Forget is not on its own line");
            }
            return { out: [...new Set(out)], inner, fold: getComputedStyle(t.querySelector("tbody tr")).display === "grid" };
          });
          folds[w] = [g.inner, g.fold];
          if (g.fold !== (g.inner <= 1000)) g.out.push("folded: " + g.fold + " at " + g.inner);
          if (g.out.length) bad.push([w, edit ? "edit" : "", g.out.join("; ")].join(" "));
        }
      }
      check(lang + " devices layout: 360 to 1850 px, with and without a name being typed: whole words, nothing sideways, 44 px, Forget on its own line in a block", bad.length === 0, bad);
      check(lang + " devices layout: a table above 1000 px of frame, blocks from there down", folds[1280][1] === false && folds[1024][1] === true && Object.values(folds).some(([w, f]) => f && w > 980) && Object.values(folds).some(([w, f]) => !f && w < 1020), folds);
      const field = [];
      for (const w of [1180, 1280, 1366, 1440]) { await page.setViewportSize({ width: w, height: 900 }); field.push([w, Math.round(await page.$eval("#dev-input", (i) => i.getBoundingClientRect().width))]); }
      check(lang + " devices layout: the field for a name has room to read it, 240 px or more", field.every(([, n]) => n >= 240), field);
      await page.setViewportSize({ width: 820, height: 900 });
      check(lang + " devices layout: in a block a date and its time stand on one line, and every Edit at the same edge", await page.evaluate(() => { const top = (n) => Math.round(n.getBoundingClientRect().top), right = [...document.querySelectorAll("#devices .dev-edit")].map((b) => Math.round(b.getBoundingClientRect().right)); return [...document.querySelectorAll("#devices td > span")].every((s) => top(s.children[0]) === top(s.children[1])) && new Set(right).size === 1; }));
      await page.setViewportSize({ width: 390, height: 900 });
      check(lang + " devices layout: in a block every value stands under its column's words", (await page.$$eval('#devices tr[data-id="11"] td:not(.act)', (ts) => ts.map((t) => getComputedStyle(t, "::before").content.slice(1, -1)))).join() === (await page.$$eval("#devices thead th", (ts) => ts.slice(1, -1).map((t) => t.textContent))).join());
      check(lang + " devices layout: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("devices on paper", async () => {
    const { ctx, page } = await setup(browser, { width: 718, height: 1000 }, { hash: "#/devices" });
    await page.waitForSelector("#devices"); await page.emulateMedia({ media: "print" });
    check("paper: Devices is a table that fits a sheet, without its buttons", await page.evaluate(() => { const t = document.querySelector("#devices"), r = t.getBoundingClientRect(); return r.right <= innerWidth + 1 && getComputedStyle(t.querySelector("tbody tr")).display === "table-row" && [...t.querySelectorAll("button, .act")].every((b) => !b.getClientRects().length) && [...t.querySelectorAll("td, th")].every((c) => c.scrollWidth <= c.clientWidth + 1 || !c.getClientRects().length); }));
    await ctx.close();
  });

  await run("fix round 1: rename and double clicks", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/devices" });
    await page.waitForSelector("#devices");
    const row = (id) => `#devices tr[data-id="${id}"]`;
    mock.delay.device_rename = 500;
    await page.click(row(12) + " .dev-name");
    await page.fill(row(12) + " input.dev-input", "Quick name");
    await page.press(row(12) + " input.dev-input", "Enter");
    check("rename: the field is held while it saves: its text stays, and nothing in the row can be pressed", (await page.inputValue(row(12) + " .dev-input")) === "Quick name" && (await page.$$eval(row(12) + " :is(input, button)", (xs) => xs.length === 4 && xs.every((x) => x.disabled))) && /Saving/.test(await page.textContent(row(12) + " .dev-save")));
    await page.hover(row(12) + " .dev-save", { force: true });
    check("rename: Saving… can be read under the pointer too", (await page.$eval(row(12) + " .dev-save", (b) => getComputedStyle(b).backgroundColor)) === "rgb(238, 241, 247)");
    await page.click(row(11) + " .dev-name");
    await page.fill(row(11) + " input.dev-input", "Typing");
    await page.waitForFunction(() => /Quick name/.test(document.querySelector('#devices tr[data-id="12"]').textContent));
    await page.waitForTimeout(700);
    check("rename: saving one row does not close an edit begun on another, nor lose what was typed", (await page.inputValue(row(11) + " input.dev-input")) === "Typing");
    await page.press(row(11) + " input.dev-input", "Escape");
    delete mock.delay.device_rename;
    // refusal falls back
    mock.devices.splice(mock.devices.findIndex((d) => d.id === 13), 1);
    await page.click(row(13) + " .dev-name");
    await page.fill(row(13) + " input.dev-input", "Ghost");
    await page.press(row(13) + " input.dev-input", "Enter");
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    check("rename: a refusal shows the message", /not on the list/.test(await toastText(page)));
    await page.waitForSelector(row(13), { state: "detached" });
    // double click on Forget's confirm
    const f0 = callsOf("device_forget").length;
    await page.click(row(11) + " .dev-forget");
    await page.waitForSelector(CF + " [data-kit-ok]");
    await page.waitForTimeout(350);                  // past the confirming button's first 300 ms
    await page.dblclick(CF + " [data-kit-ok]");
    await page.waitForFunction(() => !document.querySelector('#devices tr[data-id="11"]'));
    await page.waitForTimeout(150);
    check("forget: a double click on Confirm sends one request", callsOf("device_forget").length === f0 + 1);
    await ctx.close();
    const g = await setup(browser, { width: 1440, height: 900 }, { hash: "#/rights" });
    await g.page.waitForSelector("#who-list");
    const c0 = callsOf("set_right").length;
    await g.page.click(await cell(g.page, "Zz Lena Lead", "can_view_cost"));
    await g.page.waitForSelector(CF + " [data-kit-ok]");
    await g.page.waitForTimeout(350);
    await g.page.dblclick(CF + " [data-kit-ok]");
    await g.page.waitForFunction(() => /is on\./.test(document.querySelector("#toast").textContent));
    await g.page.waitForTimeout(150);
    check("guarded: a double click on Confirm sends one request", callsOf("set_right").length === c0 + 1);
    await g.ctx.close();
  });
};
