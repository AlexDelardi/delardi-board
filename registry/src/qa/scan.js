// Scanning a QR with the camera of the iPad at the till: the reader in the page (vendor/jsQR.js, built in by build.py), the
// Scan button, the camera panel and what a read does to the sale (scan.js, and enterCode of sale.js). The camera is a
// pretend one (qa/lib.js, opts.camera). Alone:  node qa/test.js scan
const { mock, check, norm, setup, camOff, scan, lineText, valOf, noHScroll, chooseLang, shot, actionTap, errorSaid, BUILT } = require("./lib");
const { QR } = require("./qr");
const V = { width: 1024, height: 768 };
const IPAD = { width: 1180, height: 820 };
const HELP = "Point the camera at the QR on the tag. The piece is added to the sale by itself.";
const HINT = "Hold the tag about a hand's width from the camera, in good light.";
const LICENCE = "/*! jsQR 1.4.0, Apache-2.0, https://github.com/cozmo/jsQR */";

module.exports = async (run, browser) => {
  await run("scan: the reader in the page", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, V);
    const read = await page.evaluate((rows) => {
      const s = 3, quiet = 4, w = (rows.length + 2 * quiet) * s;
      const c = document.createElement("canvas"); c.width = c.height = w;
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, w); g.fillStyle = "#000";
      rows.forEach((r, y) => [...r].forEach((b, x) => { if (b === "1") g.fillRect((x + quiet) * s, (y + quiet) * s, s, s); }));
      const found = jsQR(g.getImageData(0, 0, w, w).data, w, w, { inversionAttempts: "dontInvert" });
      return found && found.data;
    }, QR.one.rows);
    check("scan: the reader reads a QR drawn on a canvas", read === QR.one.text, read);
    check("scan: and finds nothing on a white picture", await page.evaluate(() => {
      const c = document.createElement("canvas"); c.width = c.height = 200;
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 200, 200);
      return jsQR(g.getImageData(0, 0, 200, 200).data, 200, 200, { inversionAttempts: "dontInvert" }) === null;
    }));
    check("scan: the built page holds the reader's licence line once", BUILT.split(LICENCE).length === 2, BUILT.split(LICENCE).length - 1);
    check("scan: the page asked for nothing else", !foreign.length, foreign.join());
    check("scan: no script errors", !errors.length, errors.join());
    await ctx.close();
  });

  // ------------------------------------------------------------ the button, the panel and the read
  const lines = (page) => page.$$eval("#lines .line", (n) => n.length);
  const searches = () => mock.state.calls.filter((c) => c.action === "search");
  const toastText = (page) => page.textContent("#toast").then(norm);
  const panelGone = (page) => page.waitForSelector("#scan", { state: "detached", timeout: 5000 });
  const streamed = (page) => page.waitForFunction(() => window.__camStreams.length > 0);
  const said = (page, text) => page.waitForFunction((t) => document.querySelector("#toast.show") && document.querySelector("#toast").textContent.includes(t), text, { timeout: 5000 }).then(() => true, () => false);
  const until = (page, fn, ms) => page.waitForFunction(fn, null, { timeout: ms, polling: 50 }).then(() => true, () => false);
  // the panel is out of the page and every track has ended, within half a second
  const allOff = (page) => until(page, () => !document.querySelector("#scan") && window.__camStreams.length > 0 && window.__camStreams.every((s) => s.getTracks().every((t) => t.readyState === "ended")), 500);
  const open = (viewport, camera, more) => setup(browser, viewport, { touch: true, camera, ...more });
  const done = async (name, { ctx, errors, foreign }) => {
    check(name + ": no script errors, and nothing asked for but the page and its API", !errors.length && !foreign.length, errors.concat(foreign).join(" | "));
    await ctx.close();
  };
  const ONE = { mode: "qr", rows: QR.one.rows };

  await run("scan: button", async () => {
    const box = (page, sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; });
    let s = await open(IPAD, { mode: "blank" });
    const [q, b, sel] = [await box(s.page, ".sale-find .search"), await box(s.page, "#scan-btn"), await box(s.page, "#seller")];
    check("scan button: at least 44 px high", b.h >= 44, b.h);
    check("scan button: between the search box and the seller, on their line", q.r <= b.l && b.r <= sel.l && Math.abs(b.b - q.b) < 1 && Math.abs(b.b - sel.b) < 1, JSON.stringify({ q, b, sel }));
    check("scan button: reads Scan", norm(await s.page.textContent("#scan-btn")) === "Scan");
    check("scan button: the camera is not asked for before it is pressed", (await s.page.evaluate(() => window.__camStreams.length)) === 0);
    await shot(s.page, "scan_button_1180");
    await chooseLang(s.page, "ru");
    check("scan button: in Russian Сканировать", norm(await s.page.textContent("#scan-btn")) === "Сканировать");
    // the row at every width: where the three do not fit on one line, the seller goes under, and the search box keeps room
    // for its short hint (from 900 px; under that the long one ends in dots, as it did)
    for (const w of [600, 768, 900, 1024, 1180]) {
      await s.page.setViewportSize({ width: w, height: 820 });
      await s.page.waitForTimeout(150);
      const f = await s.page.evaluate(() => { const n = document.querySelector("#q"), c = document.createElement("canvas").getContext("2d"), cs = getComputedStyle(n);
        c.font = cs.font; return { room: n.getBoundingClientRect().width - 2 - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), hint: n.placeholder, need: c.measureText(n.placeholder).width }; });
      check(`scan button: at ${w} px in Russian the search box keeps its room, no sideways scroll`, f.room >= (w < 900 ? 190 : f.need) && await noHScroll(s.page), JSON.stringify(f));
    }
    await done("scan button", s);
    s = await open({ width: 390, height: 844 }, { mode: "blank" });
    const [pq, pb] = [await box(s.page, ".sale-find .search"), await box(s.page, "#scan-btn")];
    check("scan button: on a phone under the search box and as wide", pb.t >= pq.b && Math.abs(pb.w - pq.w) < 1 && pb.h >= 44, JSON.stringify({ pq, pb }));
    check("scan button: on a phone no sideways scroll", await noHScroll(s.page));
    await shot(s.page, "scan_button_390");
    await s.page.tap("#scan-btn");
    await streamed(s.page);
    await s.page.waitForTimeout(400);
    check("scan panel: on a phone no sideways scroll", await noHScroll(s.page));
    await shot(s.page, "scan_panel_390");
    await done("scan button, phone", s);
    s = await setup(browser, IPAD, { pass: "look" });
    check("scan button: not there for a login that cannot make sales", !(await s.page.$("#scan-btn")));
    await done("scan button, no right", s);
  });

  await run("scan: one piece", async () => {
    const s = await open(IPAD, ONE), { page } = s;
    await page.evaluate(() => { const was = navigator.mediaDevices.getUserMedia; window.__asked = [];
      navigator.mediaDevices.getUserMedia = (c) => { window.__asked.push(c); return was(c); }; });
    await page.tap("#scan-btn");
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan one: the piece of the QR is on the sale", (await lines(page)) === 1 && (await lineText(page, 1, ".l-serial")) === "ZZ.00.30001");
    check("scan one: the panel is gone and the camera is off", !(await page.$("#scan")) && await camOff(page));
    check("scan one: the till says what was added", (await toastText(page)) === "Added: Messika · Move Uno Pavé Ring · ZZ.00.30001", await toastText(page));
    check("scan one: the search box has no focus, so no keyboard opens", await page.evaluate(() => document.activeElement !== document.querySelector("#q")));
    await page.waitForTimeout(600);
    check("scan one: one search, one line", searches().length === 1 && searches()[0].q === QR.one.text && (await lines(page)) === 1, JSON.stringify(searches().map((c) => c.q)));
    check("scan one: the back camera was asked for, once, without sound", JSON.stringify(await page.evaluate(() => window.__asked)) ===
      JSON.stringify([{ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }]));
    // the same tag again
    await page.waitForSelector("#toast.show", { state: "detached" }).catch(() => {});
    await page.tap("#scan-btn");
    check("scan again: the same tag is refused in words", await said(page, "Already in this sale."), await toastText(page));
    check("scan again: still one line, the camera off", (await lines(page)) === 1 && !(await page.$("#scan")) && await camOff(page));
    check("scan again: the search box has no focus", await page.evaluate(() => document.activeElement !== document.querySelector("#q")));
    await done("scan one", s);
  });

  await run("scan: shared barcode", async () => {
    const s = await open(IPAD, { mode: "qr", rows: QR.shared.rows }), { page } = s;
    for (const time of ["first", "second"]) {     // the second time the list was closed by the tap on Scan: it opens again
      await page.tap("#scan-btn");
      await panelGone(page);
      check(`scan shared, ${time} time: the list is open with the three pieces`, await until(page, () => document.querySelectorAll("#sugg:not([hidden]) .sg").length === 3, 3000));
      check(`scan shared, ${time} time: nothing is added, the box holds the code, the camera is off`, (await lines(page)) === 0 && (await valOf(page, "#q")) === QR.shared.text && await camOff(page));
    }
    await done("scan shared", s);
  });

  await run("scan: not for sale", async () => {
    const s = await open(IPAD, ONE), { page } = s;
    mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").state = "reserved";
    await page.tap("#scan-btn");
    await panelGone(page);
    await page.waitForSelector("#sugg .sg.off");
    check("scan reserved: listed with its state, not added", /ZZ\.00\.30001/.test(await page.textContent("#sugg")) && /Reserved/.test(await page.textContent("#sugg")) && (await lines(page)) === 0);
    await done("scan reserved", s);
  });

  await run("scan: unknown code", async () => {
    const s = await open(IPAD, { mode: "qr", rows: QR.unknown.rows }), { page } = s;
    await page.tap("#scan-btn");
    await panelGone(page);
    await page.waitForSelector("#sugg:not([hidden])");
    check("scan unknown: said, nothing added", norm(await page.textContent("#sugg")) === "Nothing found for “999999999999”." && (await lines(page)) === 0, await page.textContent("#sugg"));
    await done("scan unknown", s);
  });

  await run("scan: a link", async () => {
    let s = await open(IPAD, { mode: "qr", rows: QR.link.rows }), { page } = s;
    await page.tap("#scan-btn");
    await panelGone(page);
    await page.waitForSelector("#sugg:not([hidden])");
    const cut = QR.link.text.slice(0, 80);
    check("scan link: 80 characters of it are searched, once", searches().length === 1 && searches()[0].q === cut, JSON.stringify(searches().map((c) => c.q)));
    check("scan link: nothing found and nothing added", norm(await page.textContent("#sugg")) === `Nothing found for “${cut}”.` && (await lines(page)) === 0);
    check("scan link: it is shown as text only", (await page.$$eval("#sugg *", (n) => n.length)) === 1 && !(await page.$('a[href*="example.invalid"]')));
    check("scan link: the page has no sideways scroll", await noHScroll(page));
    await done("scan link", s);
    // a QR with spaces round it and with marks of HTML in it (the reader's answer is put in its place)
    s = await open(IPAD, { mode: "blank" }); page = s.page;
    await page.evaluate(() => { const says = ["", "   ", "  <img src=x id=bad>{q} $& "]; window.jsQR = () => ({ data: says.length > 1 ? says.shift() : says[0] }); });
    await page.tap("#scan-btn");
    await panelGone(page);
    await page.waitForSelector("#sugg:not([hidden])");
    check("scan link: an empty read is no read; HTML in a QR stays text", searches().length === 1 && searches()[0].q === "<img src=x id=bad>{q} $&" && !(await page.$("#bad")) &&
      norm(await page.textContent("#sugg")) === "Nothing found for “<img src=x id=bad>{q} $&”.", await page.textContent("#sugg"));
    await done("scan link, odd characters", s);
  });

  await run("scan: outside the square", async () => {
    const s = await open(IPAD, { ...ONE, offCentre: true }), { page } = s;
    await page.evaluate(() => { const was = jsQR; window.__reads = []; window.jsQR = (d, w, h, o) => { window.__reads.push({ at: performance.now(), w, h, o: JSON.stringify(o) }); return was(d, w, h, o); }; });
    await page.tap("#scan-btn");
    await streamed(page);
    await page.waitForTimeout(2000);
    check("scan outside: after 2 s the panel is open and nothing was searched", !!(await page.$("#scan video")) && searches().length === 0);
    check("scan outside: the help says what to do", norm(await page.textContent("#scan-help")) === HELP, await page.textContent("#scan-help"));
    const reads = await page.evaluate(() => window.__reads);
    check("scan outside: only the middle square is read, 60% of the shorter side, at its own pixels", reads.length > 3 && reads.every((r) => r.w === 432 && r.h === 432 && r.o === '{"inversionAttempts":"dontInvert"}'), JSON.stringify(reads.slice(0, 2)));
    check("scan outside: at most one frame every 150 ms", reads.every((r, i) => !i || r.at - reads[i - 1].at >= 149), JSON.stringify(reads.map((r) => Math.round(r.at))));
    // the square on the screen is that same part of the picture, whole and in its middle, on every shape of screen
    for (const vp of [IPAD, { width: 820, height: 1180 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(400);
      const g = await page.evaluate(() => { const r = (sel) => document.querySelector(sel).getBoundingClientRect(), v = document.querySelector("#scan video"), a = r("#scan video"), b = r("#scan .scan-square");
        return { want: 0.6 * Math.min(v.videoWidth, v.videoHeight) * Math.max(a.width / v.videoWidth, a.height / v.videoHeight), w: b.width, h: b.height,
          dx: (a.left + a.right - b.left - b.right) / 2, dy: (a.top + a.bottom - b.top - b.bottom) / 2, inside: b.width <= a.width && b.height <= a.height }; });
      check(`scan outside: the square drawn is the square read, ${vp.width} x ${vp.height}`, Math.abs(g.w - g.want) < 1.5 && Math.abs(g.h - g.want) < 1.5 && Math.abs(g.dx) < 1.5 && Math.abs(g.dy) < 1.5 && g.inside, JSON.stringify(g));
    }
    await page.setViewportSize(IPAD);
    await page.waitForTimeout(300);
    await shot(page, "scan_panel_1180");
    // a picture larger than an iPad gives (1080 high is not reached: 648) is made smaller, to 720
    await page.evaluate(() => { const v = document.querySelector("#scan video"); for (const [k, n] of [["videoWidth", 3840], ["videoHeight", 2160]]) Object.defineProperty(v, k, { get: () => n }); window.__reads = []; });
    await page.waitForFunction(() => window.__reads.length > 0);
    check("scan outside: a side over 720 px is scaled down to 720", await page.evaluate(() => window.__reads.every((r) => r.w === 720 && r.h === 720)));
    await done("scan outside", s);
  });

  for (const [name, mode, words] of [
    ["refused", "deny", "The camera is not allowed for this page. Allow the camera for this site in the browser's settings, then try again."],
    ["no camera", "none", "No camera was found on this device."],
    ["busy", "busy", "The camera could not be started. Close other apps that use it and try again."],
    ["absent", "absent", "No camera was found on this device."]]) {
    await run("scan: " + name, async () => {
      const s = await open(IPAD, { mode }), { page } = s;
      await page.tap("#scan-btn");
      await page.waitForSelector("#scan-again");
      check(`scan ${name}: the panel says why, in place of the picture`, norm(await page.textContent("#scan .modal-body")) === words + "Try again" && !(await page.$("#scan video")), await page.textContent("#scan .modal-body"));
      check(`scan ${name}: no notice`, !(await page.$("#toast.show")));
      await shot(page, "scan_" + mode);
      if (mode === "deny") {
        await page.evaluate(() => { window.__again = 0; const was = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = (c) => { window.__again++; return was(c); }; });
        await page.tap("#scan-again");
        await page.waitForFunction(() => window.__again === 1 && document.querySelector("#scan-again"));
        check("scan refused: Try again asks once more, and the keyboard's focus stays in the panel", await page.evaluate(() => window.__again === 1 && document.querySelector("#scan").contains(document.activeElement)));
      }
      await page.tap("#scan-cancel");
      await panelGone(page);
      await scan(page, "2000000000031");
      await page.waitForSelector("#lines .line");
      check(`scan ${name}: the search box works as before`, (await lines(page)) === 1);
      await done("scan " + name, s);
    });
  }
  await run("scan: allowed at the second try", async () => {
    const s = await open(IPAD, ONE), { page } = s;
    await page.evaluate(() => { const was = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = (c) => { navigator.mediaDevices.getUserMedia = was; return Promise.reject(new DOMException("no", "NotAllowedError")); }; });
    await page.tap("#scan-btn");
    await page.tap("#scan-again");
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan second try: the camera opens and the piece is added", (await lines(page)) === 1 && await camOff(page));
    await done("scan second try", s);
  });

  await run("scan: ways out", async () => {
    const s = await open(IPAD, { mode: "blank" }), { page } = s;
    const opened = async () => {
      await page.evaluate(() => { window.__camStreams = []; });
      await page.tap("#scan-btn");
      await streamed(page);
      await page.waitForFunction(() => document.querySelector("#scan video").videoWidth > 0);
    };
    for (const [how, leave] of [
      ["×", () => page.tap("#scan-close")], ["Cancel", () => page.tap("#scan-cancel")], ["Escape", () => page.keyboard.press("Escape")],
      ["the scrim", () => page.touchscreen.tap(20, 400)],
      ["closeScan(), twice", () => page.evaluate(() => { closeScan(); closeScan(); })],
      ["the page in the background", () => page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
        delete document.visibilityState;
      })],
      ["another screen", () => page.evaluate(() => { location.hash = "#/tickets"; })],
      ["Lock", () => page.evaluate(() => lockNow())]]) {
      await opened();
      const on = !(await camOff(page));
      await leave();
      check(`scan ways out: ${how} closes the panel and stops the camera`, on && await allOff(page), on ? "still on" : "the camera was never on");
      if (how === "another screen") { await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#scan-btn"); }
    }
    check("scan ways out: nothing was searched", searches().length === 0);
    await done("scan ways out", s);
  });

  await run("scan: late permission", async () => {
    const s = await open(IPAD, { ...ONE, delay: 600 }), { page } = s;
    await page.tap("#scan-btn");
    check("scan late: it says that the camera is starting", norm(await page.textContent("#scan-help")) === "Starting the camera…");
    await page.tap("#scan-cancel");
    await streamed(page);                          // given after the panel was closed: only now camOff says something
    await page.waitForTimeout(900);
    check("scan late: no panel, no line, no search, the camera off", !(await page.$("#scan")) && (await lines(page)) === 0 && searches().length === 0 && await camOff(page));
    // closed and opened again before the first answer: only the second one is shown, the first is stopped
    await page.evaluate(() => { window.__camStreams = []; });
    await page.tap("#scan-btn");
    await page.tap("#scan-cancel");
    await page.tap("#scan-btn");
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan late: opened again meanwhile, one line and both cameras off", (await lines(page)) === 1 && (await page.evaluate(() => window.__camStreams.length)) === 2 && await camOff(page));
    // refused after the panel was closed: it does not come back
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => new Promise((_, no) => setTimeout(() => no(new DOMException("no", "NotAllowedError")), 200)); });
    await page.tap("#scan-btn");
    await page.tap("#scan-cancel");
    await page.waitForTimeout(500);
    check("scan late: a late refusal opens nothing", !(await page.$("#scan")));
    await done("scan late", s);
  });

  await run("scan: search fails", async () => {
    const s = await open(IPAD, ONE), { page } = s;
    const tap = await actionTap(page, "search", (b, n) => (n <= 2 ? { status: 500, body: { error: "Zz broken" } } : n === 3 ? "hold" : "pass"), 1000);
    await scan(page, "2000000000031");             // the same failure of a typed search, to compare the words
    const typed = await errorSaid(page);
    await page.click("#toast .toast-x");
    await page.tap("#scan-btn");
    await panelGone(page);
    const read = await errorSaid(page);
    check("scan fails: said as for a typed search, nothing added", !!read && read === typed && (await lines(page)) === 0 && await camOff(page), typed + " / " + read);
    await page.tap("#scan-btn");
    check("scan fails: no answer in the time limit is said", await said(page, "The server did not answer. Try again."), await toastText(page));
    await tap.late();
    await page.waitForTimeout(200);
    check("scan fails: the late answer adds nothing", (await lines(page)) === 0);
    await page.tap("#scan-btn");
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan fails: the next scan adds the piece", (await lines(page)) === 1 && tap.n === 4);
    await done("scan fails", s);
  });

  await run("scan: hint", async () => {
    const s = await open(IPAD, { mode: "blank" }, { clock: true }), { page } = s;
    const help = () => page.textContent("#scan-help").then(norm);
    await page.tap("#scan-btn");
    await page.waitForFunction((t) => document.querySelector("#scan-help").textContent === t, HELP);
    await page.clock.runFor(8000);
    check("scan hint: not yet after 8 s", (await help()) === HELP, await help());
    await page.clock.runFor(2500);
    check("scan hint: after 10 s the help is the hint, the camera still on", (await help()) === HINT && !(await camOff(page)) && !!(await page.$("#scan video")), await help());
    await page.tap("#scan-cancel");
    await done("scan hint", s);
  });

  await run("scan: Russian", async () => {
    const s = await open(IPAD, { mode: "blank" }), { page } = s;
    await chooseLang(page, "ru");
    await page.tap("#scan-btn");
    await streamed(page);
    await page.waitForFunction(() => !/Включаем/.test(document.querySelector("#scan-help").textContent));
    const t = await page.evaluate(() => ["#scan-title", "#scan-help", "#scan-cancel"].map((q) => document.querySelector(q).textContent));
    check("scan Russian: the title, the help and Cancel", JSON.stringify(t) === JSON.stringify(["Сканировать бирку", "Наведите камеру на QR-код на бирке. Изделие добавится в продажу само.", "Отмена"]), t.join(" | "));
    // every line of the design's table, as written there
    const ru = { "Scan": "Сканировать", "Starting the camera…": "Включаем камеру…",
      [HINT]: "Держите бирку на расстоянии ладони от камеры, при хорошем свете.", "Added: {what}": "Добавлено: {what}",
      "The camera is not allowed for this page. Allow the camera for this site in the browser's settings, then try again.": "Камера для этой страницы не разрешена. Разрешите камеру для этого сайта в настройках браузера и попробуйте ещё раз.",
      "No camera was found on this device.": "На этом устройстве камера не найдена.",
      "The camera could not be started. Close other apps that use it and try again.": "Не удалось включить камеру. Закройте другие приложения, которые её используют, и попробуйте ещё раз." };
    const off = await page.evaluate((ru) => Object.entries(ru).filter(([k, v]) => RU[k] !== v).map(([k]) => k), ru);
    check("scan Russian: the other words", !off.length, off.join(" | "));
    await done("scan Russian", s);
  });
};
