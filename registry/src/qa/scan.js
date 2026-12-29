// Scanning a QR with the camera of the iPad at the till: the reader in the page (vendor/jsQR.js, built in by build.py), the
// Scan button, the camera panel and what a read does to the sale (scan.js, and enterCode of sale.js). The camera is a
// pretend one (qa/lib.js, opts.camera). Alone:  node qa/test.js scan
const { mock, check, norm, setup, camOff, scan, lineText, valOf, noHScroll, chooseLang, shot, actionTap, errorSaid, toPay, draftOf, CORS, BUILT } = require("./lib");
const { QR } = require("./qr");
const V = { width: 1024, height: 768 };
const IPAD = { width: 1180, height: 820 };
const HELP = "Point the camera at the QR on the tag. The piece is added to the sale by itself.";
const HINT = "Hold the tag about a hand's width from the camera, in good light.";
const WRONG = "This is not a Delardi tag";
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
    // the picture never leaves the device: the page has no way to make a file or a stream of it
    const ways = ["toDataURL", "toBlob", "MediaRecorder", "captureStream"].filter((w) => BUILT.includes(w));
    check("scan: the built page holds nothing that makes a file or a stream of a picture", BUILT.length > 100000 && !ways.length, ways.join());
    check("scan: the page asked for nothing else", !foreign.length, foreign.join());
    check("scan: no script errors", !errors.length, errors.join());
    await ctx.close();
  });

  // ------------------------------------------------------------ the button, the panel and the read
  const lines = (page) => page.$$eval("#lines .line", (n) => n.length);
  const FIRST = "2000000000048";                   // the barcode of ZZ.00.40001, the first piece of a sale that a code joins late
  const serials = (page) => page.evaluate(() => S.sale.lines.map((l) => l.serial).join());
  // the serials of the last suspended sale, as the service holds them
  const draft = () => { const d = mock.state.drafts[mock.state.drafts.length - 1], id = d ? d.lines.map((l) => l.piece_id) : []; return mock.state.pieces.filter((p) => id.includes(p.piece_id)).map((p) => p.serial).join(); };
  const searches = () => mock.state.calls.filter((c) => c.action === "search");
  const toastText = (page) => page.textContent("#toast").then(norm);
  const whyShown = (page) => page.$("#scan-why").then((n) => (n ? n.textContent() : null));     // the small line under "could not be started"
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
  const helpIs = (page, text) => page.waitForFunction((t) => { const n = document.querySelector("#scan-help"); return !!n && n.textContent === t; }, text, { timeout: 5000 }).then(() => true, () => false);

  // the page's twin of the database's lbl_tag_code_ok, on the same examples
  await run("scan: what a tag code is", async () => {
    const s = await open(V, { mode: "blank" });
    const ok = (list) => s.page.evaluate((list) => list.map((t) => tagCodeOk(t)), list);
    const yes = ["200000000011", "200000000028", "299999999994", "299900000016"];
    const no = ["200000000012", "299900000017", "20000000001", "2000000000011", "100000000014", "20000000001a", "ZZ.00.30001", "200000 000011", " 200000000011", "200000000011\n", ""];
    const [y, n] = [await ok(yes), await ok(no)];
    check("scan tag code: the examples are tag codes", y.every((x) => x === true), JSON.stringify(y));
    check("scan tag code: a wrong check digit, 11 and 13 digits, a first digit 1, letters, white space, nothing: none is", n.every((x) => x === false), JSON.stringify(no.filter((t, i) => n[i] !== false)));
    await done("scan tag code", s);
  });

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
    check("scan button: in Russian Скан", norm(await s.page.textContent("#scan-btn")) === "Скан");
    // the row at every width: where the three do not fit on one line, the seller goes under, and the search box keeps room
    // for its hint ("scan: the search's hint" has which one)
    for (const w of [600, 768, 900, 1024, 1180]) {
      await s.page.setViewportSize({ width: w, height: 820 });
      await s.page.waitForTimeout(150);
      const f = await s.page.evaluate(() => { const n = document.querySelector("#q"), c = document.createElement("canvas").getContext("2d"), cs = getComputedStyle(n);
        c.font = cs.font; return { room: n.getBoundingClientRect().width - 2 - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), hint: n.placeholder, need: c.measureText(n.placeholder).width }; });
      check(`scan button: at ${w} px in Russian the search box keeps its room, no sideways scroll`, f.room >= Math.max(190, f.need) && await noHScroll(s.page), JSON.stringify(f));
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
    await s.page.waitForFunction(() => document.body.textContent.includes("Your account cannot make sales."));
    check("scan button: not there for a login that cannot make sales", !(await s.page.$("#scan-btn")));
    await done("scan button, no right", s);
  });

  // The row of the search, Scan and the seller at the sizes of the iPads, and the list under the search box. The seller's box
  // gives way (220 to 160 px) before the row breaks; the list hangs from the search box, not from the row.
  await run("scan: the row", async () => {
    for (const lang of ["en", "ru"]) {
      const s = await open(IPAD, { mode: "blank" }), { page } = s;
      if (lang === "ru") await chooseLang(page, "ru");
      await scan(page, "2000000000024");           // a barcode of three pieces
      await page.waitForFunction(() => document.querySelectorAll("#sugg:not([hidden]) .sg").length === 3);
      for (const [w, h, kind] of [[768, 1024, "one"], [820, 1180, "one"], [1080, 810, "one"], [1180, 820, "one"], [1280, 800, "one"], [1366, 1024, "one"], [1024, 768, "any"], [900, 800, "any"], [600, 900, "any"], [390, 844, "phone"]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(150);
        const m = await page.evaluate(() => {
          const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width }; };
          const text = (n, t) => { const cs = getComputedStyle(n), c = document.createElement("canvas").getContext("2d"); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            return n.getBoundingClientRect().width - 2 - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - c.measureText(t).width; };
          const q = document.querySelector("#q"), sel = document.querySelector("#seller"), btn = document.querySelector("#scan-btn");
          return { q: r("#q"), scan: r("#scan-btn"), seller: r("#seller"), box: r(".sale-find .field-stack"), row: r(".sale-find"), list: r("#sugg"),
            hint: text(q, q.placeholder), words: text(sel, sel.selectedOptions[0].textContent) - 22, btn: btn.scrollWidth <= btn.clientWidth };   // the browser keeps up to 22 px for the arrow of a list
        });
        const at = `scan row ${lang} ${w} x ${h}: `, all = JSON.stringify(m), clear = (a, b) => a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
        const level = Math.abs(m.q.b - m.scan.b) < 1 && m.q.r <= m.scan.l;
        if (kind === "one") check(at + "the search, Scan and the seller on one line, in this order", level && Math.abs(m.q.b - m.seller.b) < 1 && m.scan.r <= m.seller.l, all);
        if (kind === "any") check(at + "Scan on the line of the search box", level, all);
        if (kind !== "phone") check(at + "the search box is at least 240 px wide", m.q.w >= 240, all);
        check(at + "nothing overlaps, nothing is cut, no sideways scroll", clear(m.q, m.scan) && clear(m.q, m.box) && clear(m.scan, m.box) && m.box.r <= m.row.r + 0.5 && m.btn && m.words >= 0 && m.hint >= 0 && await noHScroll(page), all);
        check(at + "the list is 4 px under the search box and as wide as the row", Math.abs(m.list.t - m.q.b - 4) < 1 && Math.abs(m.list.l - m.row.l) < 1 && Math.abs(m.list.w - m.row.w) < 1, all);
        if (w === 1180 || w === 1024 || w === 390) await shot(page, `scan_row_${lang}_${w}`);
      }
      await done("scan row " + lang, s);
    }
  });

  // The hint in the empty search box: the longest of three that the box has room for, never one that ends in dots. The browser
  // itself is asked: the box it draws the hint in (closed to the page, open to the debugger) gets each of the three in turn.
  await run("scan: the search's hint", async () => {
    const HINTS = ["Scan or type: barcode, serial, article, name…", "Scan or find a piece", "Find a piece"];
    const drawn = async (cdp, words) => {
      const { result } = await cdp.send("Runtime.evaluate", { expression: 'document.querySelector("#q")' });
      const { node } = await cdp.send("DOM.describeNode", { objectId: result.objectId, depth: -1, pierce: true });
      const all = (n) => [n, ...(n.shadowRoots || []).flatMap(all), ...(n.children || []).flatMap(all)];
      const hint = all(node).find((n) => (n.attributes || []).includes("-webkit-input-placeholder"));
      const { object } = await cdp.send("DOM.resolveNode", { backendNodeId: hint.backendNodeId });
      return (await cdp.send("Runtime.callFunctionOn", { objectId: object.objectId, returnByValue: true, arguments: [{ value: words }], functionDeclaration: `function (words) {
        const was = this.textContent, need = words.map((t) => { this.textContent = t; return this.scrollWidth; });
        this.textContent = was;
        const fits = need.map((n) => n <= this.clientWidth);
        return { shown: was, room: this.clientWidth, need, want: words[fits.includes(true) ? fits.indexOf(true) : words.length - 1], cut: this.scrollWidth > this.clientWidth };
      }` })).result.value;
    };
    for (const lang of ["en", "ru"]) {
      const s = await open(IPAD, { mode: "blank" }), { page } = s;
      if (lang === "ru") await chooseLang(page, "ru");
      const words = await page.evaluate((h) => h.map((k) => tr(k)), HINTS), cdp = await s.ctx.newCDPSession(page);
      for (const [w, h] of [[390, 844], [600, 900], [768, 1024], [820, 1180], [900, 800], [1024, 768], [1080, 810], [1180, 820], [1280, 800], [1366, 1024]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(150);
        const m = await drawn(cdp, words), all = JSON.stringify(m);
        check(`scan hint of the search, ${lang} ${w} x ${h}: not cut`, !m.cut, all);
        check(`scan hint of the search, ${lang} ${w} x ${h}: the longest that fits`, m.shown === m.want, all);
      }
      check(`scan hint of the search, ${lang}: the browser's search sign takes no room in the box`, await page.evaluate(() => [...document.styleSheets].some((f) => [...f.cssRules].some((r) => r.selectorText === ".sale-find #q::-webkit-search-decoration" && r.style.display === "none"))));
      // by the field's own font, not by the window: with wider letters the same box gets the shortest
      await page.addStyleTag({ content: "#q { font-size: 23px !important; }" });
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.waitForTimeout(150);
      const m = await drawn(cdp, words);
      check(`scan hint of the search, ${lang}: in wider letters the shortest, whole`, m.shown === words[2] && m.want === words[2] && !m.cut, JSON.stringify(m));
      await done("scan hint of the search " + lang, s);
    }
  });

  await run("scan: one piece", async () => {
    const s = await open(IPAD, ONE), { page } = s;
    await page.evaluate(() => { const was = navigator.mediaDevices.getUserMedia; window.__asked = [];
      navigator.mediaDevices.getUserMedia = (c) => { window.__asked.push(c); return was(c); }; });
    await page.tap("#scan-btn");
    const v = await page.$eval("#scan video", (n) => ({ plays: n.hasAttribute("playsinline"), mutedAt: n.hasAttribute("muted"), muted: n.muted, auto: n.hasAttribute("autoplay") && n.autoplay }));
    check("scan one: the video plays in its place, mute and by itself", v.plays && v.mutedAt && v.muted && v.auto, JSON.stringify(v));
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan one: the piece of the QR is on the sale", (await lines(page)) === 1 && (await lineText(page, 1, ".l-serial")) === "ZZ.00.30001");
    check("scan one: the panel is gone and the camera is off", !(await page.$("#scan")) && await camOff(page));
    check("scan one: the till says what was added", (await toastText(page)) === "Added: Messika · Move Uno Pavé Ring · ZZ.00.30001", await toastText(page));
    check("scan one: the search box has no focus, so no keyboard opens", await page.evaluate(() => document.activeElement !== document.querySelector("#q")));
    check("scan one: the focus is on the new Scan button", (await page.evaluate(() => document.activeElement.id)) === "scan-btn", await page.evaluate(() => document.activeElement.tagName));
    await page.waitForTimeout(600);
    check("scan one: one search, one line", searches().length === 1 && searches()[0].q === QR.one.text && (await lines(page)) === 1, JSON.stringify(searches().map((c) => c.q)));
    check("scan one: the back camera was asked for, once, without sound", JSON.stringify(await page.evaluate(() => window.__asked)) ===
      JSON.stringify([{ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }]));
    await done("scan one", s);
  });

  await run("scan: same tag again", async () => {
    const s = await open(IPAD, ONE), { page } = s;
    await scan(page, "ZZ.00.30001");
    await page.waitForSelector("#lines .line");
    await page.tap("#scan-btn");
    check("scan again: the same tag is refused in words", await said(page, "Already in this sale."), await toastText(page));
    check("scan again: still one line, the camera off", (await lines(page)) === 1 && !(await page.$("#scan")) && await camOff(page));
    check("scan again: the search box has no focus", await page.evaluate(() => document.activeElement !== document.querySelector("#q")));
    check("scan again: the search box is empty for what is typed next, the list is shut", (await valOf(page, "#q")) === "" && !(await page.isVisible("#sugg")), await valOf(page, "#q"));
    await done("scan again", s);
  });

  // the tag of a sold piece: that piece alone, though two more of its barcode can be sold
  await run("scan: a sold piece", async () => {
    const s = await open(IPAD, { mode: "qr", rows: QR.sold.rows }), { page } = s;
    for (const time of ["first", "second"]) {     // the second time the list was closed by the tap on Scan: it opens again
      await page.tap("#scan-btn");
      await panelGone(page);
      check(`scan sold, ${time} time: the list is open with that piece alone`, await until(page, () => document.querySelectorAll("#sugg:not([hidden]) .sg").length === 1, 3000));
      const row = norm(await page.textContent("#sugg .sg.off").catch(() => "no such row"));
      check(`scan sold, ${time} time: it says Sold and cannot be tapped`, /ZZ\.00\.20003/.test(row) && /Sold/.test(row) && !(await page.$("#sugg button.sg")), row);
      check(`scan sold, ${time} time: nothing is added, the box holds the code, the camera is off`, (await lines(page)) === 0 && (await valOf(page, "#q")) === QR.sold.text && await camOff(page));
    }
    check("scan sold: each time asked afresh", searches().length === 2 && searches().every((c) => c.q === QR.sold.text), JSON.stringify(searches().map((c) => c.q)));
    await done("scan sold", s);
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

  // two states that only a tag can bring: any other text leaves such a piece out
  await run("scan: not received, in transit", async () => {
    for (const [state, words] of [["not_received", { en: "Not received", ru: "Не получено" }], ["in_transit", { en: "In transit", ru: "В пути" }]]) for (const lang of ["en", "ru"]) {
      const s = await open(IPAD, ONE), { page } = s, n = `scan ${state}, ${lang}: `;
      if (lang === "ru") await chooseLang(page, "ru");
      mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").state = state;
      await page.tap("#scan-btn");
      await panelGone(page);
      await page.waitForSelector("#sugg .sg", { timeout: 5000 });
      const rows = await page.$$eval("#sugg .sg", (all) => all.map((r) => [r.matches("div.off"), r.querySelector(".sg-s").textContent.includes("ZZ.00.30001"), r.querySelector(".sg-st").textContent]));
      check(n + "one greyed row with that state in words", JSON.stringify(rows) === JSON.stringify([[true, true, words[lang]]]), JSON.stringify(rows));
      check(n + "nothing is added, the camera is off, no error", (await lines(page)) === 0 && await camOff(page) && !(await page.$("#toast.err.show")), await toastText(page));
      await done(n.slice(0, -2), s);
    }
  });

  await run("scan: unknown code", async () => {
    const s = await open(IPAD, { mode: "qr", rows: QR.unknown.rows }), { page } = s;
    await page.tap("#scan-btn");
    await panelGone(page);
    await page.waitForSelector("#sugg:not([hidden])");
    const read = norm(await page.textContent("#sugg"));
    check("scan unknown: said, nothing added", norm(await page.textContent("#sugg")) === "Nothing found for “299900000030”." && (await lines(page)) === 0, await page.textContent("#sugg"));
    await done("scan unknown", s);
    // typed on a fresh page: on this one it would be answered from the list that the camera's read left
    const t = await open(IPAD, { mode: "blank" });
    await scan(t.page, QR.unknown.text);
    await t.page.waitForSelector("#sugg:not([hidden])", { timeout: 5000 });
    const typed = norm(await t.page.textContent("#sugg"));
    check("scan unknown: the same as for the code typed", typed === read && (await lines(t.page)) === 0, typed);
    check("scan unknown: the service was asked for the typed code, once", searches().length === 1 && searches()[0].q === QR.unknown.text, JSON.stringify(searches().map((c) => c.q)));
    await done("scan unknown, typed", t);
  });

  // any QR that holds no tag code: said in the panel, never searched, and the camera looks on
  await run("scan: not a Delardi tag", async () => {
    for (const name of ["wrong", "serial", "link", "broken"]) {
      const s = await open(IPAD, { mode: "qr", rows: QR[name].rows }), { page } = s, n = `scan, not a tag, ${name}: `;
      await page.tap("#scan-btn");
      check(n + "the help line says so", await helpIs(page, WRONG), await page.textContent("#scan-help").catch(() => "no panel"));
      await page.waitForTimeout(500);
      check(n + "the panel is open and the camera on", !!(await page.$("#scan video")) && !(await camOff(page)));
      check(n + "nothing is searched, nothing is added, no notice", searches().length === 0 && (await lines(page)) === 0 && !(await page.$("#toast.show")), JSON.stringify(searches().map((c) => c.q)));
      check(n + "its text is nowhere on the page", (await valOf(page, "#q")) === "" && !(await page.evaluate((t) => document.body.innerHTML.includes(t), QR[name].text.slice(0, 11))) && !(await page.isVisible("#sugg")));
      if (name === "link") { check(n + "the page has no sideways scroll", await noHScroll(page)); await shot(page, "scan_not_a_tag"); }
      if (await page.$("#scan-cancel")) await page.tap("#scan-cancel");
      await done(n.slice(0, -2), s);
    }
    // what the reader answers is put in its place. White space or control characters alone are no read, so no wrong tag either;
    // marks of HTML are never drawn; round a tag code both go
    const s = await open(IPAD, { mode: "blank" }), { page } = s;
    await page.evaluate(() => { window.__looks = 0; window.__says = "   "; window.jsQR = () => { window.__looks++; return { data: window.__says }; }; });
    await page.tap("#scan-btn");
    for (const [what, says] of [["spaces", "   "], ["control characters", "\u0000\n \t\u007F\u001F"]]) {
      await page.evaluate((t) => { window.__says = t; window.__looks = 0; }, says);
      await until(page, () => window.__looks >= 3 || !document.querySelector("#scan"), 3000);
      check(`scan, not a tag: a QR of ${what} only is no read, the camera looks on`, (await helpIs(page, HELP)) && !(await camOff(page)) && searches().length === 0, await page.textContent("#scan-help").catch(() => "no panel"));
    }
    await page.evaluate(() => { window.__says = "<img src=x id=bad>{q} $&"; });
    check("scan, not a tag: HTML in a QR is said to be no tag, and is not drawn", (await helpIs(page, WRONG)) && !(await page.$("#bad")) && searches().length === 0);
    await page.evaluate((t) => { window.__says = "\u001D " + t + "\n\u0004"; }, QR.one.text);
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan, not a tag: control characters and spaces round a tag code are left out", searches().length === 1 && searches()[0].q === QR.one.text && (await lines(page)) === 1, JSON.stringify(searches().map((c) => c.q)));
    await done("scan, not a tag, odd characters", s);
  });

  // The help line through one opening: each text is written once, for it is read out when it changes. The clock of the page is
  // the checks' own (it also runs by itself: 2.5 s or more are left at each step), the pictures are sent by show.
  await run("scan: a wrong tag, then a Delardi one", async () => {
    const s = await open(IPAD, { mode: "dark" }, { clock: true }), { page } = s;
    const show = (rows) => page.evaluate((rows) => {      // that QR in the middle of the picture, or nothing
      const g = window.__camDark, px = 4, quiet = 4;
      g.fillStyle = "#666"; g.fillRect(0, 0, 1280, 720);
      if (rows) {
        const w = (rows.length + 2 * quiet) * px, x0 = (1280 - w) / 2, y0 = (720 - w) / 2;
        g.fillStyle = "#fff"; g.fillRect(x0, y0, w, w); g.fillStyle = "#000";
        rows.forEach((r, y) => [...r].forEach((b, x) => { if (b === "1") g.fillRect(x0 + (x + quiet) * px, y0 + (y + quiet) * px, px, px); }));
      }
      window.__camStreams[0].getVideoTracks()[0].requestFrame();
    }, rows);
    const help = () => page.textContent("#scan-help").then(norm, () => "no panel"), said = () => page.evaluate(() => window.__said);
    // the picture with that QR, or with none, is read from now on
    const seen = (qr) => page.evaluate(() => { window.__reads = []; }).then(() => page.waitForFunction((qr) => window.__reads.length > 1 && window.__reads.slice(-2).every((r) => r === qr), qr, { timeout: 5000 }));
    await page.evaluate(() => { const was = jsQR; window.__reads = []; window.jsQR = (...a) => { const r = was(...a); window.__reads.push(r ? r.data : ""); return r; }; });
    await page.tap("#scan-btn");
    await page.waitForFunction(() => window.__camStreams.length === 1 && document.querySelector("#scan video").srcObject);
    await page.evaluate(() => { window.__said = []; const n = document.querySelector("#scan-help"); new MutationObserver((all) => all.forEach(() => window.__said.push(n.textContent))).observe(n, { childList: true, characterData: true, subtree: true }); });
    await show(QR.link.rows);
    check("scan wrong, then right: the wrong one is said", await helpIs(page, WRONG), await help());
    await page.clock.runFor(12000);
    check("scan wrong, then right: held in view for 12 s the line stays, written once, no hint", (await help()) === WRONG && JSON.stringify(await said()) === JSON.stringify([WRONG]), JSON.stringify(await said()));
    await show(null);
    await seen("");
    await page.clock.runFor(500);
    check("scan wrong, then right: 0.5 s after it is gone the line still stands", (await help()) === WRONG, await help());
    await page.clock.runFor(2600);
    check("scan wrong, then right: 3 s after it is gone the first line is back", (await help()) === HELP, await help());
    await page.clock.runFor(3000);
    check("scan wrong, then right: 6 s after it no hint yet", (await help()) === HELP, await help());
    await page.clock.runFor(4000);
    check("scan wrong, then right: 10 s after it the hint", (await help()) === HINT, await help());
    await show(QR.wrong.rows);
    check("scan wrong, then right: another wrong one takes the hint's place", await helpIs(page, WRONG), await help());
    check("scan wrong, then right: each line was written once, nothing is searched, the camera is on", JSON.stringify(await said()) === JSON.stringify([WRONG, HELP, HINT, WRONG]) && searches().length === 0 && !(await camOff(page)), JSON.stringify(await said()));
    await show(QR.one.rows);
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan wrong, then right: the Delardi tag in the same opening is added and said", (await lines(page)) === 1 && (await toastText(page)) === "Added: Messika · Move Uno Pavé Ring · ZZ.00.30001", await toastText(page));
    check("scan wrong, then right: one opening, one search, the camera is off", (await page.evaluate(() => window.__camStreams.length)) === 1 && searches().length === 1 && searches()[0].q === QR.one.text && !(await page.$("#scan")) && await camOff(page));
    await done("scan wrong, then right", s);
  });

  // a tag code and other text in the search box, as a handheld scanner types them
  await run("scan: typed", async () => {
    const s = await open(IPAD, { mode: "blank" }), { page } = s;
    await scan(page, QR.one.text);
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan typed: a tag code and Enter add its piece", (await lines(page)) === 1 && (await lineText(page, 1, ".l-serial")) === "ZZ.00.30001");
    await scan(page, "  299900000047 ");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2, null, { timeout: 5000 });
    check("scan typed: with spaces round it too", (await lineText(page, 2, ".l-serial")) === "ZZ.00.40001");
    for (const text of [QR.link.text, "<img src=x id=bad>{q} $&"]) {     // text that is not a code is searched as before, and shown as text only
      const n = searches().length;
      await scan(page, text);
      const shown = await page.waitForFunction((t) => document.querySelector("#sugg:not([hidden])") && document.querySelector("#sugg").textContent === "Nothing found for “" + t + "”.", text, { timeout: 5000 }).then(() => true, () => false);
      check(`scan typed: ${text.slice(0, 8)}… is searched once and shown as text only`, shown && searches().length === n + 1 && searches()[n].q === text && (await page.$$eval("#sugg *", (k) => k.length)) === 1 &&
        !(await page.$("#bad, a[href*='example.invalid']")) && (await lines(page)) === 2, await page.textContent("#sugg"));
      check(`scan typed: ${text.slice(0, 8)}…, no sideways scroll`, await noHScroll(page));
    }
    await done("scan typed", s);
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

  for (const [name, mode, words, code] of [
    ["refused", "deny", "The camera is not allowed for this page. Allow the camera for this site in the browser's settings, then try again."],
    ["no camera", "none", "No camera was found on this device."],
    ["busy", "busy", "The camera could not be started. Close other apps that use it and try again.", "NotReadableError"],
    ["absent", "absent", "No camera was found on this device."]]) {
    await run("scan: " + name, async () => {
      const s = await open(IPAD, { mode }), { page } = s;
      await page.tap("#scan-btn");
      await page.waitForSelector("#scan-again");
      check(`scan ${name}: the panel says why, in place of the picture`, norm(await page.textContent("#scan .modal-body")) === words + (code ? "Details: " + code : "") + "Try again" && !(await page.$("#scan video")), await page.textContent("#scan .modal-body"));
      check(`scan ${name}: ${code ? "the details name the cause" : "no details, the words say the cause"}`, (await whyShown(page)) === (code ? "Details: " + code : null), await whyShown(page));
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

  // The camera is given, and then something fails: said in the panel, never a dead picture. What failed is in the console,
  // once for each opening; the group expects exactly that.
  const BUSY = "The camera could not be started. Close other apps that use it and try again.";
  const failed = async (page, name, ms, code) => {
    const shown = await page.waitForSelector("#scan-again", { timeout: ms }).then(() => true, () => false);
    check(`scan ${name}: the panel says so and offers Try again`, shown && norm(await page.textContent("#scan .modal-body")) === BUSY + "Details: " + code + "Try again" && !(await page.$("#scan video")), norm(await page.textContent("#scan").catch(() => "no panel")));
    check(`scan ${name}: the details name the cause`, (await whyShown(page)) === "Details: " + code, await whyShown(page));
    check(`scan ${name}: the camera is off`, (await page.evaluate(() => window.__camStreams.length)) > 0 && await camOff(page));
  };
  const inConsole = (s, name, want) => { check(`scan ${name}: the console names it, once`, s.errors.join(" | ") === want, s.errors.join(" | ") || "nothing"); s.errors.length = 0; };

  await run("scan: the reader fails", async () => {
    let s = await open(IPAD, ONE), { page } = s;
    await page.evaluate(() => { window.__was = jsQR; window.__looks = 0; window.jsQR = () => { window.__looks++; throw new Error("zz reader"); }; });
    await page.tap("#scan-btn");
    await failed(page, "reader fails", 2000, "reader Error");
    await page.waitForTimeout(400);
    check("scan reader fails: after five looks, and no more", (await page.evaluate(() => window.__looks)) === 5, await page.evaluate(() => window.__looks));
    inConsole(s, "reader fails", "console: Scan: the picture could not be read: Error: zz reader");
    await page.evaluate(() => { window.jsQR = window.__was; });
    await page.tap("#scan-again");
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan reader fails: Try again reads", (await lines(page)) === 1 && await camOff(page));
    await done("scan reader fails", s);
    // once, or now and then but never five in a row: the reading goes on
    s = await open(IPAD, ONE); page = s.page;
    await page.evaluate(() => { const was = jsQR; let n = 0; window.jsQR = (...a) => { n++; if (n <= 4 || (n > 5 && n <= 9)) throw new Error("zz reader"); return n === 5 ? null : was(...a); }; });
    await page.tap("#scan-btn");
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan reader fails at times: the piece is added all the same", (await lines(page)) === 1 && await camOff(page));
    inConsole(s, "reader fails at times", "console: Scan: the picture could not be read: Error: zz reader");
    await done("scan reader fails at times", s);
    s = await open(IPAD, ONE); page = s.page;
    await page.evaluate(() => { const was = jsQR; window.jsQR = () => { window.jsQR = was; throw new Error("zz reader"); }; });
    await page.tap("#scan-btn");
    await page.waitForSelector("#lines .line", { timeout: 5000 });
    check("scan reader fails once: the piece is added", (await lines(page)) === 1 && await camOff(page));
    inConsole(s, "reader fails once", "console: Scan: the picture could not be read: Error: zz reader");
    await done("scan reader fails once", s);
  });
  await run("scan: the picture does not play", async () => {
    const s = await open(IPAD, { mode: "blank" }), { page } = s;
    const plays = (name) => page.evaluate((name) => { HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException("zz play", name)); }, name);
    await plays("NotAllowedError");
    await page.tap("#scan-btn");
    await failed(page, "play refused", 2000, "play NotAllowedError");
    inConsole(s, "play refused", "console: Scan: the picture does not play: NotAllowedError: zz play");
    await page.tap("#scan-cancel");
    await plays("AbortError");
    await page.tap("#scan-btn");
    await page.waitForTimeout(500);
    check("scan play interrupted: the panel stays with its picture", !!(await page.$("#scan video")) && !(await camOff(page)));
    await page.tap("#scan-cancel");
    await done("scan play", s);
  });
  await run("scan: the camera ends by itself", async () => {
    const s = await open(IPAD, { mode: "blank" }), { page } = s;
    await page.tap("#scan-btn");
    await streamed(page);
    await page.waitForFunction(() => document.querySelector("#scan video").videoWidth > 0);
    await page.evaluate(() => window.__camStreams[0].getTracks().forEach((t) => { t.stop(); t.dispatchEvent(new Event("ended")); }));
    await failed(page, "camera ended", 1000, "ended");
    // that of an opening closed already says nothing in the one after it
    await page.tap("#scan-cancel");
    await page.tap("#scan-btn");
    await page.waitForFunction(() => window.__camStreams.length === 2);
    await page.evaluate(() => window.__camStreams[0].getTracks().forEach((t) => t.dispatchEvent(new Event("ended"))));
    await page.waitForTimeout(200);
    check("scan camera ended: an earlier camera does not close this one", !!(await page.$("#scan video")) && !(await camOff(page)));
    await page.tap("#scan-cancel");
    await done("scan camera ended", s);
  });
  await run("scan: refused without a reason", async () => {
    const s = await open(IPAD, { mode: "blank" }), { page } = s;
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(undefined); });
    await page.tap("#scan-btn");
    const shown = await page.waitForSelector("#scan-again", { timeout: 1000 }).then(() => true, () => false);
    check("scan refused without a reason: could not be started, Try again", shown && norm(await page.textContent("#scan .modal-body")) === BUSY + "Details: unknownTry again", norm(await page.textContent("#scan .modal-body")));
    // the name is text, whatever it holds, and the same in Russian
    await page.tap("#scan-cancel");
    await chooseLang(page, "ru");
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject({ name: "<img id=bad>{why} $&" }); });
    await page.tap("#scan-btn");
    await page.waitForSelector("#scan-again");
    check("scan refused: the details are text only, and in Russian", (await whyShown(page)) === "Подробности: <img id=bad>{why} $&" && !(await page.$("#bad")), await whyShown(page));
    await done("scan refused without a reason", s);
  });
  // given, but no picture ever comes: the clock of the page is the checks' own
  await run("scan: no picture comes", async () => {
    let s = await open(IPAD, { mode: "dark" }, { clock: true }), { page } = s;
    const help = () => page.$("#scan-help").then((n) => (n ? n.textContent() : "no help line")).then(norm);
    const none = () => page.evaluate(() => { const v = document.querySelector("#scan video"); return !!v && !!v.srcObject && (v.videoWidth === 0 || v.readyState < 2); });
    const given = (n) => page.waitForFunction((n) => window.__camStreams.length === n && document.querySelector("#scan video") && document.querySelector("#scan video").srcObject, n);
    await page.tap("#scan-btn");
    await given(1);
    await page.clock.runFor(3000);                 // the clock also runs by itself: 3 s are left for the reads on a busy machine
    check("scan no picture: before 6 s the camera is starting, nothing has failed", (await none()) && (await help()) === "Starting the camera…" && !(await page.$("#scan-again")) && !(await camOff(page)), await help());
    await page.clock.runFor(3500);
    await failed(page, "no picture", 1000, "no-picture");
    inConsole(s, "no picture", "console: Scan: no picture came");
    await page.evaluate(() => { window.__again = 0; const was = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = (c) => { window.__again++; return was(c); }; });
    if (await page.$("#scan-again")) await page.tap("#scan-again");
    const anew = await given(2).then(() => true, () => false);
    check("scan no picture: Try again asks for the camera anew", anew && (await page.evaluate(() => window.__again)) === 1 && (await help()) === "Starting the camera…" && !(await camOff(page)), await help());
    await page.tap("#scan-cancel");
    await done("scan no picture", s);
    // the first picture comes late: the line changes with it, and the 10 s of the hint count from it
    s = await open(IPAD, { mode: "dark" }, { clock: true }); page = s.page;
    await page.tap("#scan-btn");
    await given(1);
    await page.clock.runFor(3000);
    check("scan late picture: until it comes the camera is starting", (await none()) && (await help()) === "Starting the camera…", await help());
    await page.evaluate(() => { const g = window.__camDark; g.fillStyle = "#666"; g.fillRect(0, 0, 1280, 720); window.__camStreams[0].getVideoTracks()[0].requestFrame(); });
    const seen = await page.waitForFunction((t) => document.querySelector("#scan video").videoWidth > 0 && document.querySelector("#scan-help").textContent === t, HELP, { timeout: 3000 }).then(() => true, () => false);
    check("scan late picture: with it the help says what to do", seen, await help());
    await page.clock.runFor(8000);
    check("scan late picture: 8 s after it no hint yet, and no failure", (await help()) === HELP && !(await page.$("#scan-again")), await help());
    await page.clock.runFor(2500);
    check("scan late picture: 10 s after it the hint", (await help()) === HINT && !(await camOff(page)), await help());
    await page.tap("#scan-cancel");
    await done("scan late picture", s);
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

  // the answer comes after the seller left the sale: nothing is added, nothing is said
  await run("scan: left during the search", async () => {
    const held = async (before) => {
      const s = await open(IPAD, ONE), { page } = s;
      if (before) { await scan(page, "2000000000048"); await page.waitForSelector("#lines .line"); }
      const tap = await actionTap(page, "search", "hold", 1500);
      await page.evaluate(() => { const was = enterCode; window.__ends = []; enterCode = async (...a) => { const r = await was(...a); window.__ends.push(r); return r; }; });
      await page.tap("#scan-btn");
      for (let i = 0; i < 100 && !tap.n; i++) await page.waitForTimeout(50);
      return { s, page, tap };
    };
    const ended = (page) => page.waitForFunction(() => window.__ends.length > 0, null, { timeout: 4000 }).then(() => page.evaluate(() => window.__ends.join()), () => "no end");
    let { s, page, tap } = await held(false);
    check("scan left: the panel is gone and the camera off before the search answers", tap.n === 1 && tap.held.length === 1 && !(await page.$("#scan")) && (await page.evaluate(() => window.__camStreams.length)) === 1 && await camOff(page));
    await page.evaluate(() => lockNow());
    await tap.late();
    let end = await ended(page);
    await page.waitForTimeout(200);
    check("scan left, locked: nothing is added and nothing said", end === "left" && (await page.evaluate(() => S.sale.lines.length)) === 0 && !/Added/.test(await toastText(page)), end + " / " + await toastText(page));
    await done("scan left, locked", s);
    for (const answer of ["comes", "does not come"]) {
      ({ s, page, tap } = await held(true));
      await toPay(page);
      if (answer === "comes") await tap.late();
      end = await ended(page);
      await page.waitForTimeout(200);
      check(`scan left, on the payment, the answer ${answer}: still one line, nothing said`, end === "left" && (await page.evaluate(() => S.sale.lines.length)) === 1 && !(await page.$("#toast.show")), end + " / " + await toastText(page));
      await page.evaluate(() => { location.hash = "#/sale"; });
      await page.waitForSelector("#scan-btn");
      check(`scan left, on the payment, the answer ${answer}: back on the sale no list is open`, !(await page.isVisible("#sugg")) && (await lines(page)) === 1);
      await done(`scan left, on the payment, the answer ${answer}`, s);
    }
  });

  // the answer comes after the sale it was scanned for has gone from the screen: the piece never joins the next client's sale
  await run("scan: the sale changes before the answer", async () => {
    const PIECE = "Messika · Move Uno Pavé Ring · ZZ.00.30001";
    const NOT_ADDED = { en: "The scanned piece was not added: the sale on screen changed. Scan it again.",
      ru: "Отсканированное изделие не добавлено: продажа на экране сменилась. Отсканируйте ещё раз." };
    // a sale with one line, and the search for the next piece (ask) asked and not answered yet
    const held = async (ask, lang) => {
      const s = await open(IPAD, ONE), { page } = s;
      if (lang) await chooseLang(page, lang);
      await scan(page, FIRST);
      await page.waitForSelector("#lines .line");
      const first = await serials(page), tap = await actionTap(page, "search", "hold");
      await page.evaluate(() => { const was = enterCode; window.__ends = []; window.__sale = S.sale; enterCode = async (...a) => { const r = await was(...a); window.__ends.push(r); return r; }; });
      await ask(page);
      for (let i = 0; i < 100 && !tap.n; i++) await page.waitForTimeout(50);
      return { s, page, tap, first };
    };
    const camera = (page) => page.tap("#scan-btn");
    const suspended = async (page, words) => {
      await page.tap("#suspend");
      return await said(page, words) && (await lines(page)) === 0 && await page.evaluate(() => S.sale !== window.__sale);
    };
    const answered = async (page, tap) => {
      await tap.late();
      await page.waitForFunction(() => window.__ends.length > 0, null, { timeout: 4000 });
      await page.waitForTimeout(200);
      return page.evaluate(() => window.__ends.join());
    };
    for (const [lang, set] of [["en", "Sale suspended as #"], ["ru", "Продажа отложена"]]) {
      const n = `scan, sale changed, ${lang}: `, { s, page, tap, first } = await held(camera, lang === "ru" && lang);
      check(n + "the sale is suspended before the search answers", tap.held.length === 1 && await suspended(page, set), await toastText(page));
      const end = await answered(page, tap);
      check(n + "the new sale has no line", (await lines(page)) === 0 && (await serials(page)) === "", await serials(page));
      const err = await page.$("#toast.err.show .toast-text"), words = err ? await err.textContent() : "no error: " + await toastText(page);
      check(n + "the till says so, as an error that stays", words === NOT_ADDED[lang] && end === "changed", end + " / " + words);
      check(n + "no list is open and the search box is empty", !(await page.isVisible("#sugg")) && (await valOf(page, "#q")) === "", await valOf(page, "#q"));
      check(n + "the suspended sale holds only the first piece", !!first && draft() === first, draft());
      await done(n.slice(0, -2), s);
    }
    // away and back to the same sale: the piece was scanned for it, and joins it
    {
      const n = "scan, back on the same sale: ", { s, page, tap, first } = await held(camera);
      await page.evaluate(() => { location.hash = "#/tickets"; });
      await page.waitForSelector("#screen-tickets");
      await page.evaluate(() => { location.hash = "#/sale"; });
      await page.waitForSelector("#scan-btn");
      const same = tap.held.length === 1 && await page.evaluate(() => S.sale === window.__sale), end = await answered(page, tap);
      check(n + "the piece is added to it once", same && end === "added" && (await serials(page)) === first + ",ZZ.00.30001" && (await lines(page)) === 2, end + " / " + await serials(page));
      check(n + "it is said, with no error", (await toastText(page)) === "Added: " + PIECE && !(await page.$("#toast.err")), await toastText(page));
      await done(n.slice(0, -2), s);
    }
    // the typed path, a handheld scanner's too, has the same guard and its own sentence
    const TYPED = { en: "The piece was not added: the sale on screen changed. Enter it again.",
      ru: "Изделие не добавлено: продажа на экране сменилась. Введите его ещё раз." };
    const typing = (page) => scan(page, "2000000000031");
    for (const [lang, set] of [["en", "Sale suspended as #"], ["ru", "Продажа отложена"]]) {
      const n = `typed, sale changed, ${lang}: `, { s, page, tap, first } = await held(typing, lang === "ru" && lang);
      const gone = tap.held.length === 1 && await suspended(page, set), end = await answered(page, tap);
      check(n + "the new sale has no line", gone && (await lines(page)) === 0 && (await serials(page)) === "", await serials(page));
      const err = await page.$("#toast.err.show .toast-text"), words = err ? await err.textContent() : "no error: " + await toastText(page);
      check(n + "the till says so, as an error that stays", words === TYPED[lang] && end === "changed", end + " / " + words);
      check(n + "no list is open and the search box is empty", !(await page.isVisible("#sugg")) && (await valOf(page, "#q")) === "", await valOf(page, "#q"));
      check(n + "the suspended sale holds only the first piece", !!first && draft() === first, draft());
      await done(n.slice(0, -2), s);
    }
    // a text that several pieces answer to opens no list on the new sale either, and what is typed there meanwhile stays
    {
      const n = "typed, sale changed, a list: ", { s, page, tap } = await held((page) => scan(page, "2000000000024"));
      const gone = tap.held.length === 1 && await suspended(page, "Sale suspended as #");
      await page.evaluate(() => { document.querySelector("#q").value = "Z"; });
      const end = await answered(page, tap);
      check(n + "none opens, nothing is added, the new text stays in the box", gone && end === "changed" && !(await page.isVisible("#sugg")) && (await lines(page)) === 0 && (await valOf(page, "#q")) === "Z", end + " / " + await valOf(page, "#q"));
      await done(n.slice(0, -2), s);
    }
    // the search fails after the sale changed: the till's own sentence, not the error of the server
    {
      const n = "typed, sale changed, the search fails: ", { s, page, tap, first } = await held(typing);
      const gone = tap.held.length === 1 && await suspended(page, "Sale suspended as #");
      await page.evaluate(() => { const t = document.querySelector("#toast"); window.__told = []; new MutationObserver(() => window.__told.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
      await tap.held.shift().r.fulfill({ status: 500, contentType: "application/json", headers: CORS, body: JSON.stringify({ error: "Zz broken" }) });
      const words = await errorSaid(page);
      await page.waitForTimeout(200);
      const end = await page.evaluate(() => window.__ends.join()), told = await page.evaluate(() => window.__told.join(" | "));
      check(n + "the till says that the piece was not added", gone && words === TYPED.en && end === "changed", end + " / " + words);
      check(n + "the error of the server is never shown", told.includes(TYPED.en) && !/Zz broken/.test(told + await page.textContent("body")), told);
      check(n + "no list is open and no line is added", !(await page.isVisible("#sugg")) && (await lines(page)) === 0 && (await serials(page)) === "" && draft() === first, await serials(page));
      await done(n.slice(0, -2), s);
    }
    // on the same sale it is added as before: with the seller still there, on another screen, and with the till locked
    for (const [where, leave] of [["still on it", () => {}], ["on Tickets", (page) => page.evaluate(() => { location.hash = "#/tickets"; }).then(() => page.waitForSelector("#screen-tickets"))], ["locked", (page) => page.evaluate(() => lockNow())]]) {
      const n = `typed, the same sale, ${where}: `, { s, page, tap, first } = await held(typing);
      await leave(page);
      const same = tap.held.length === 1 && await page.evaluate(() => S.sale === window.__sale), end = await answered(page, tap);
      check(n + "the late answer is added as before, with no error", same && end === "added" && (await serials(page)) === first + ",ZZ.00.30001" && !(await page.$("#toast.err.show")), end + " / " + await serials(page));
      await done(n.slice(0, -2), s);
    }
  });

  // What is suspended is the sale as it stood at the tap on Suspend. A piece entered before that is answered, by any way in, is
  // not added: it would be on no sale at all.
  await run("scan: entered while the sale is being suspended", async () => {
    const NOT_ADDED = { en: "The piece was not added: the sale was being suspended.", ru: "Изделие не добавлено: продажа в этот момент откладывалась." };
    const SET = { en: (n) => `Sale suspended as #${n}.`, ru: (n) => `Продажа отложена под №${n}.` };
    const typing = (page) => scan(page, "2000000000031"), camera = (page) => page.tap("#scan-btn");
    const row = async (page) => { await scan(page, "2000000000024"); await page.waitForSelector("#sugg:not([hidden]) button.sg"); await page.tap("#sugg button.sg"); };
    const asked = async (page, tap) => { for (let i = 0; i < 100 && !tap.n; i++) await page.waitForTimeout(50); return tap.held.length === 1; };
    // a sale with one line; Suspend is tapped and held, the piece is entered before that or after, and its answer lets through
    const entered = async (enter, first, lang) => {
      const s = await open(IPAD, ONE), { page } = s;
      if (lang === "ru") await chooseLang(page, "ru");
      await scan(page, FIRST);
      await page.waitForSelector("#lines .line");
      const suspend = await actionTap(page, "suspend", "hold"), search = await actionTap(page, "search", enter === row ? "pass" : "hold");
      await page.evaluate(() => { const was = addPiece, t = document.querySelector("#toast"); window.__sale = S.sale; window.__tries = 0; window.__told = [];
        addPiece = (...a) => { const r = was(...a); window.__tries++; return r; };
        new MutationObserver(() => window.__told.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
      let both = true;
      const steps = [async () => { await enter(page); if (enter !== row) both = await asked(page, search) && both; }, async () => { await page.tap("#suspend"); both = await asked(page, suspend) && both; }];
      for (const step of first === "Suspend" ? steps.reverse() : steps) await step();
      if (enter !== row) await search.late();
      await page.waitForFunction(() => window.__tries > 0, null, { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(200);
      return { s, page, suspend, both: both && await page.evaluate(() => window.__tries === 1 && S.sale === window.__sale) };
    };
    const error = (page) => page.$("#toast.err.show .toast-text").then((n) => (n ? n.textContent() : "no error"));
    const clear = async (page) => !(await page.isVisible("#sugg")) && (await valOf(page, "#q")) === "" && await page.evaluate(() => !S.search.open && !S.search.pieces && !S.search.busy && S.search.q === "");
    for (const [what, enter, first, lang] of [["typed, then Suspend", typing, "code", "en"], ["Suspend, then typed", typing, "Suspend", "en"], ["the camera, then Suspend", camera, "code", "en"],
      ["Suspend, then the camera", camera, "Suspend", "en"], ["Suspend, then a row of the list", row, "Suspend", "en"], ["typed, then Suspend, in Russian", typing, "code", "ru"]]) {
      const n = `being suspended, ${what}: `, { s, page, suspend, both } = await entered(enter, first, lang);
      check(n + "the piece is not added to the sale on its way", both && (await serials(page)) === "ZZ.00.40001" && (await lines(page)) === 1, both + " / " + await serials(page));
      check(n + "the till says so, as an error", (await error(page)) === NOT_ADDED[lang], await error(page));
      check(n + "no list is open, the box is empty", await clear(page), await valOf(page, "#q"));
      await suspend.late();
      await page.waitForFunction(() => S.sale !== window.__sale, null, { timeout: 4000 });
      const note = await page.waitForSelector("#toast .toast-note", { timeout: 1000 }).then((k) => k.textContent(), () => "no note"), id = mock.state.drafts[mock.state.drafts.length - 1].draft_id;
      check(n + "the suspended sale holds what it had at the tap, the new one nothing", draft() === "ZZ.00.40001" && (await serials(page)) === "" && (await lines(page)) === 0, draft() + " / " + await serials(page));
      check(n + "the error stands, with the number of the suspended sale under it", (await error(page)) === NOT_ADDED[lang] && note === SET[lang](id), await error(page) + " / " + note);
      check(n + "no list is open on the new sale, the box is empty", await clear(page), await valOf(page, "#q"));
      const told = await page.evaluate(() => window.__told.join(" | "));
      check(n + "it was never said to be added", !/Added|Добавлено/.test(told), told);
      if (what === "typed, then Suspend") {
        await page.waitForTimeout(3300);
        check(n + "the note goes after its 3 seconds, the error stays", !(await page.$("#toast .toast-note")) && (await error(page)) === NOT_ADDED[lang], await toastText(page));
      }
      await done(n.slice(0, -2), s);
    }
    // refused, or not known: the sale stays as it was, without the piece, under the notice that Suspend gives by itself
    for (const [how, words] of [["refused", "piece ZZ.00.40001 is in suspended sale 9"], ["not known", "It is not known whether the sale was suspended. Look in Suspended before you do it again."]]) {
      const n = `being suspended, then ${how}: `, { s, page, suspend, both } = await entered(typing, "code", "en");
      const before = await error(page);
      if (how === "refused") { mock.state.drafts.push(draftOf(9, "ZZ.00.40001")); await suspend.late(); } else await suspend.held.shift().r.abort("failed");
      const shown = await said(page, words);
      check(n + "the piece was said not to be added, then the notice of Suspend", both && before === NOT_ADDED.en && shown && !!(await page.$("#toast.err.show")), before + " / " + await toastText(page));
      check(n + "the same sale stays with its old line, no list, the box empty", await page.evaluate(() => S.sale === window.__sale) && (await serials(page)) === "ZZ.00.40001" && (await lines(page)) === 1 && await clear(page), await serials(page));
      await done(n.slice(0, -2), s);
    }
  });

  // "Sell this" of the Catalogue shows the sale too while its piece is looked up (sell.js onSale): a read then is taken
  await run("scan: during Sell this", async () => {
    const s = await open(IPAD, ONE), { page } = s;
    const tap = await actionTap(page, "search", (b) => (b.q === "ZZ.00.40001" ? "hold" : "pass"));
    await page.evaluate(() => { location.hash = "#/sell/ZZ.00.40001"; });
    for (let i = 0; i < 100 && !tap.n; i++) await page.waitForTimeout(50);
    check("scan during Sell this: its piece is still looked up", tap.held.length === 1 && !!(await page.$("#sell-wait")) && (await page.evaluate(() => location.hash)) === "#/sell/ZZ.00.40001");
    await page.tap("#scan-btn");
    const added = await said(page, "Added: Messika · Move Uno Pavé Ring · ZZ.00.30001");
    check("scan during Sell this: the piece read is added and said", added && (await lines(page)) === 1 && (await valOf(page, "#q")) === "" && await camOff(page), (await toastText(page)) + " / " + await valOf(page, "#q"));
    await page.evaluate(() => { window.jsQR = () => null; });     // a panel left open while the answer comes
    await page.tap("#scan-btn");
    await page.waitForSelector("#scan .scan-square:not([hidden])");
    await tap.late();
    await page.waitForFunction(() => location.hash === "#/sale");
    await page.waitForTimeout(300);
    const both = await page.$$eval("#lines .line .l-serial", (n) => n.map((x) => x.textContent).join());
    check("scan during Sell this: then the Catalogue's piece joins, each once", both === "ZZ.00.30001,ZZ.00.40001", both);
    check("scan during Sell this: the panel and the camera go together, open or closed", !!(await page.$("#scan video")) === !(await camOff(page)));
    if (await page.$("#scan-cancel")) await page.tap("#scan-cancel");
    check("scan during Sell this: after Cancel the camera is off", !(await page.$("#scan")) && await camOff(page));
    await done("scan during Sell this", s);
  });

  await run("scan: hint", async () => {
    const s = await open(IPAD, { mode: "blank" }, { clock: true }), { page } = s;
    const help = () => page.textContent("#scan-help").then(norm);
    await page.tap("#scan-btn");
    await page.waitForFunction((t) => document.querySelector("#scan-help").textContent === t, HELP);
    await page.clock.runFor(8000);
    check("scan hint: 8 s after the first picture not yet, and the camera has not failed", (await help()) === HELP && !(await page.$("#scan-again")) && !(await camOff(page)), await help());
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
    await page.evaluate((t) => { window.jsQR = () => ({ data: t }); }, QR.link.text);
    check("scan Russian: a QR that is not ours", await helpIs(page, "Это не бирка Delardi"), await page.textContent("#scan-help").catch(() => "no panel"));
    // every line of the design's table, as written there
    const ru = { "Scan": "Скан", "Starting the camera…": "Включаем камеру…",
      [HINT]: "Держите бирку на расстоянии ладони от камеры, при хорошем свете.", [WRONG]: "Это не бирка Delardi", "Added: {what}": "Добавлено: {what}", "Details: {why}": "Подробности: {why}",
      "The camera is not allowed for this page. Allow the camera for this site in the browser's settings, then try again.": "Камера для этой страницы не разрешена. Разрешите камеру для этого сайта в настройках браузера и попробуйте ещё раз.",
      "No camera was found on this device.": "На этом устройстве камера не найдена.",
      "The camera could not be started. Close other apps that use it and try again.": "Не удалось включить камеру. Закройте другие приложения, которые её используют, и попробуйте ещё раз." };
    const off = await page.evaluate((ru) => Object.entries(ru).filter(([k, v]) => RU[k] !== v).map(([k]) => k), ru);
    check("scan Russian: the other words", !off.length, off.join(" | "));
    await done("scan Russian", s);
  });
};
