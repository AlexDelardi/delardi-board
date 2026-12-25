// Devices: names, Forget, failures, the layout. (Run by qa/test.js.)
const { path, mock, CF, yes, no, cfInfo, check, setup, names, callsOf, toastText, go, person } = require("./lib");

module.exports = async (run, browser) => {
  await run("devices", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#tab-devices");
    await page.waitForSelector("#devices");
    check("devices: reached from the tabs, with its own address", (await page.getAttribute("#tab-devices", "aria-current")) === "page" && (await page.evaluate(() => location.hash)) === "#/devices" && (await page.textContent(".screen .title")) === "Devices");
    check("devices: the columns", JSON.stringify(await page.$$eval("#devices thead th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Name", "What the browser says", "First signed in by", "People", "First seen", "Last used", ""]));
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
    // blur saves
    await page.click(row(13) + " .dev-name");
    await page.fill(row(13) + " input.dev-input", "Stockroom Mac");
    await page.click("h1.title");
    await page.waitForFunction(() => /Stockroom Mac/.test(document.querySelector('#devices tr[data-id="13"]').textContent));
    check("devices rename: leaving the field saves", mock.devices.find((d) => d.id === 13).name === "Stockroom Mac");
    // unchanged blur sends nothing
    const b2 = callsOf("device_rename").length;
    await page.click(row(13) + " .dev-name"); await page.click("h1.title"); await page.waitForTimeout(120);
    check("devices rename: leaving it unchanged sends nothing", callsOf("device_rename").length === b2);
    // empty clears to the label
    await page.click(row(11) + " .dev-name");
    await page.fill(row(11) + " input.dev-input", "");
    await page.press(row(11) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /Not named/.test(document.querySelector('#devices tr[data-id="11"] .dev-name').textContent));
    check("devices rename: an empty name is sent and clears it", callsOf("device_rename").slice(-1)[0].name === "" && mock.devices.find((d) => d.id === 11).name === null);
    await page.waitForTimeout(300);   // the list read that follows a rename
    // a refusal
    mock.devices.splice(mock.devices.findIndex((d) => d.id === 13), 1);
    await page.click(row(13) + " .dev-name");
    await page.fill(row(13) + " input.dev-input", "Late");
    await page.press(row(13) + " input.dev-input", "Enter");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    await page.waitForFunction(() => !document.querySelector('#devices tr[data-id="13"]'));
    check("devices rename: a refusal is shown as the page's ordinary error and the list is read again", /not on the list/.test(await toastText(page)) && !(await page.$(row(13))));
    // markup in a name is text
    await page.click(row(12) + " .dev-name");
    await page.fill(row(12) + " input.dev-input", "<img src=x onerror=window.__xss=1>");
    await page.press(row(12) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /img src/.test(document.querySelector('#devices tr[data-id="12"] .dev-name').textContent));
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
    check("kinds: the across-devices pause has its own words", /Sign-in paused \(one person's new devices\)/.test(await page.textContent('#notices > li[data-id="902"] .tag.line')) && /Sign-in paused \(one device\)/.test(await page.textContent('#notices > li[data-id="901"] .tag.line')));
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
    check("kinds (Russian): the across-devices pause in Russian", /Вход приостановлен \(новые устройства одного человека\)/.test(await ru.page.textContent('#notices > li[data-id="902"] .tag.line')));
    await ru.ctx.close();
  });

  await run("devices failing", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/devices" });
    await page.waitForSelector("#devices");
    mock.failNext = "device_forget";
    await page.click('#devices tr[data-id="11"] .dev-forget'); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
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

  // Devices at a phone width and at a desktop width: the name is never split inside a word when it can sit on one line,
  // number, name and Edit share a line, the page itself never scrolls sideways, and a long value stays in its own cell.
  await run("devices layout", async () => {
    const SHORT = "Neo 16", SPACED = "Zz counter tablet by the fitting room1", SOLID = "ZzAAAAAAAAAABBBBBBBBBBCCCCCCCCCCDDDDDDDD";
    const PEOPLE = ["Zz Person One", "Zz Person Two", "Zz Person Three", "Zz Person Four", "Zz Person Five", "Zz Person Six"];
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      const tag = "devices layout " + w + ": ";
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { hash: "#/devices", touch: w < 600 });
      await page.waitForSelector("#devices");
      mock.devices[0].name = SHORT; mock.devices[1].name = SPACED; mock.devices[2].name = SOLID; mock.devices[2].people = PEOPLE;
      await page.evaluate(() => { location.hash = "#/people"; }); await page.waitForTimeout(60);
      await page.evaluate(() => { location.hash = "#/devices"; });
      await page.click("#tab-devices"); await page.waitForTimeout(50);
      await page.waitForFunction(() => /Neo 16/.test(document.querySelector("#devices").textContent));
      const geo = (id) => page.evaluate((i) => {
        const r = document.querySelector('#devices tr[data-id="' + i + '"]');
        const box = (e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, h: b.height }; };
        const nm = r.querySelector(".dev-name"), cs = getComputedStyle(nm), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
        const range = document.createRange(); range.selectNodeContents(nm);
        return { num: box(r.querySelector(".dev-num")), name: box(nm), edit: box(r.querySelector(".dev-edit")), lh, lines: Math.round(range.getBoundingClientRect().height / lh),
          cell: box(r.querySelector("td")), label: box(r.querySelector("td:nth-child(2)")), wrap: box(document.querySelector(".table-wrap")),
          spill: nm.scrollWidth - nm.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth };
      }, id);
      const a = await geo(11), b = await geo(12), c = await geo(13);
      check(tag + "a short name is one line (not split inside a word)", a.name.h <= 1.6 * a.lh && a.lines === 1, a);
      check(tag + "number, name and Edit sit on one line", Math.abs(a.num.t - a.name.t) < a.lh && a.edit.t < a.name.b && a.edit.b > a.name.t && a.num.r <= a.name.l + 1, a);
      check(tag + "a 40-character name with spaces takes at most 3 lines and stays in its cell", b.lines <= 3 && b.name.r <= b.cell.r + 1 && b.edit.r <= b.cell.r + 1, b);
      check(tag + "a 40-character name without spaces stays in its cell", c.name.r <= c.cell.r + 1 && c.edit.r <= c.cell.r + 1 && c.lines <= 6 && c.spill <= 1, c);
      check(tag + "the page body does not scroll sideways", a.page <= 0 && b.page <= 0 && c.page <= 0, [a.page, b.page, c.page]);
      if (w >= 1000) check(tag + "the name sits level with the other cells of its row", Math.abs((a.name.t + a.name.b) / 2 - (a.label.t + a.label.b) / 2) <= 6, a);
      else check(tag + "the table scrolls inside its own box, the first column stays in view", (await page.evaluate(() => { const w = document.querySelector(".table-wrap"); return w.scrollWidth > w.clientWidth; })), a);
      // the tap area: 44 px high around the one-line look, and a tap 20 px above or below the middle lands on the control
      const tap = await page.evaluate(() => {
        const out = {};
        for (const cls of ["dev-edit", "dev-name"]) {
          const e = document.querySelector('#devices tr[data-id="11"] .' + cls), r = e.getBoundingClientRect(), cy = (r.top + r.bottom) / 2, cx = (r.left + r.right) / 2;
          const hit = (y) => { const x = document.elementFromPoint(cx, y); return !!x && x.closest("." + cls) === e; };
          out[cls] = { hitsAbove: hit(cy - 20), hitsBelow: hit(cy + 20), middle: hit(cy) };
        }
        return out;
      });
      check(tag + "Edit and the name keep a 44 px tap area (a tap 20 px above and below lands on them)", Object.values(tap).every((x) => x.hitsAbove && x.hitsBelow && x.middle), tap);
      // the edit state: the field fits the cell
      await page.click('#devices tr[data-id="13"] .dev-name');
      const inp = await page.evaluate(() => { const i = document.querySelector('#devices tr[data-id="13"] input.dev-input'), td = i.closest("td"), x = i.getBoundingClientRect(), t = td.getBoundingClientRect(); return { w: x.width, l: x.left, r: x.right, tl: t.left, tr: t.right, sw: document.documentElement.scrollWidth - innerWidth }; });
      check(tag + "the edit field fits its cell and is wide enough to read", inp.w >= 120 && inp.r <= inp.tr + 1 && inp.l >= inp.tl - 1 && inp.sw <= 0, inp);
      if (process.env.SHOT5) {
        const dir = process.env.SHOT5, nm = w < 600 ? "390" : "1280";
        await page.screenshot({ path: dir + "/slice3-task5-devices-" + nm + (w < 600 ? "-edit" : "") + ".png" });
        await page.keyboard.press("Escape"); await page.waitForTimeout(60);
        if (w < 600) await page.screenshot({ path: dir + "/slice3-task5-devices-390.png" });
      }
      check(tag + "no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // Russian at a phone width: whole words stay whole, nothing sideways, Edit can be tapped
  await run("devices layout ru", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { lang: "ru", hash: "#/devices", touch: true });
    await page.waitForSelector("#devices");
    mock.devices[0].name = "Zz Neo 16"; mock.devices[1].name = null;
    await page.evaluate(() => { location.hash = "#/people"; }); await page.waitForTimeout(60);
    await page.click("#tab-devices"); await page.waitForSelector("#devices");
    for (const [id, words] of [[11, 3], [12, 2]]) {
      const g = await page.evaluate((i) => {
        const r = document.querySelector('#devices tr[data-id="' + i + '"]'), nm = r.querySelector(".dev-name"), ed = r.querySelector(".dev-edit");
        const lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)); };
        const b = ed.getBoundingClientRect(), cy = (b.top + b.bottom) / 2, cx = (b.left + b.right) / 2, h = (y) => { const x = document.elementFromPoint(cx, y); return !!x && x.closest(".dev-edit") === ed; };
        return { name: nm.textContent, nameLines: lines(nm), edit: ed.textContent, editLines: lines(ed), spill: nm.scrollWidth - nm.clientWidth, tapUp: h(cy - 20), tapDown: h(cy + 20), page: document.documentElement.scrollWidth - innerWidth };
      }, id);
      check("devices layout ru 390: device " + id + " keeps whole words (" + g.name + ")", g.nameLines <= words && g.editLines === 1 && g.spill <= 1 && g.edit === "Изменить", g);
      check("devices layout ru 390: device " + id + ": Edit is tappable and the page does not scroll sideways", g.tapUp && g.tapDown && g.page <= 0, g);
    }
    check("devices layout ru 390: the unnamed device shows the placeholder", (await page.textContent('#devices tr[data-id="12"] .dev-name')) === "Без названия");
    if (process.env.SHOT5) await page.screenshot({ path: process.env.SHOT5 + "/slice3-task5-devices-390-ru.png" });
    check("devices layout ru 390: no script errors", errors.length === 0, errors);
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
    check("rename: the row shows the new name at once, before the service answers", /Quick name/.test(await page.textContent(row(12) + " .dev-name")));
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
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("rename: a refusal shows the message", /not on the list/.test(await toastText(page)));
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
    await g.page.waitForSelector("#matrix");
    const c0 = callsOf("set_right").length;
    await g.page.click(`.cell[data-person="${person("Zz Lena Lead").person_id}"][data-right="can_view_cost"]`);
    await g.page.waitForSelector(CF + " [data-kit-ok]");
    await g.page.waitForTimeout(350);
    await g.page.dblclick(CF + " [data-kit-ok]");
    await g.page.waitForFunction(() => /is on\./.test(document.querySelector("#toast").textContent));
    await g.page.waitForTimeout(150);
    check("guarded: a double click on Confirm sends one request", callsOf("set_right").length === c0 + 1);
    await g.ctx.close();
  });
};
