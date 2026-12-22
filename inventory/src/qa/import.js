// Import (#/import): the guide, the preview, the load, the rows that wait.
// One of the files qa/test.js runs; alone:  node qa/test.js import
const { fs, path, mock, SHOTS, check, norm, CF, yes, no, cfInfo, rowsAre, setup, login, handedOver, settled, noHScroll,
  chooseLang, back, shot, openId } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------- the upload: status, pieces in transit, new designs (stock upload statuses r1)
  // A workbook made in the page from the template's headings: { heading: value } per row; the rest stays empty.
  const makeUpload = async (page, name, rows) => {
    const b64 = await page.evaluate((rows) => new Promise((res) => {
      const heads = UPLOAD_COLIBRI.concat(UPLOAD_OURS.map((c) => c[0]));
      const cols = heads.map((title, i) => ({ title, key: "c" + i }));
      const data = rows.map((r) => Object.fromEntries(heads.map((h, i) => ["c" + i, h in r ? r[h] : ""])));
      const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(kitXlsx("Лист1", cols, data));
    }), rows);
    return { name, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(b64, "base64") };
  };
  const impRows = (page) => page.$$eval("#imp-rows tbody tr", (ns) => ns.map((n) => ({ cls: n.className, tags: [...n.querySelectorAll(".tag")].map((t) => t.textContent.trim()),
    msgs: [...n.querySelectorAll(".imp-msg")].map((m) => m.textContent.replace(/\s+/g, " ").trim()) })));
  await run("import guide: what to fill and how", async () => {
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await settled(page);
    await page.click("#tab-import");
    await page.waitForSelector("#imp-guide");
    check("guide: closed on arrival, its line a 44 px target", await page.$eval("#imp-guide", (d) => d.open === false && d.querySelector("summary").getBoundingClientRect().height >= 44));
    await page.click("#imp-guide > summary");
    check("guide: opens on a click", await page.$eval("#imp-guide", (d) => d.open === true));
    const steps = await page.$$eval("#imp-guide-steps > li", (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    const guideRules = norm(await page.textContent("#imp-guide-rules"));
    const rules0 = guideRules;
    check("guide: says what is read from Colibri's own columns, with their letters",
      /Цена продажи, долл \(S\) sets the shelf price/.test(guideRules) && /× 12 500/.test(guideRules) && /Код цвета \(J\) or Наименование цвета \(I\) picks the colour/.test(guideRules)
      && /Размер \(K\) and Штрих Код \(T\) are taken when a piece is created/.test(guideRules), guideRules.slice(-420));
    check("guide: five numbered steps", steps.length === 5, String(steps.length));
    check("guide: the three required cells are named by their headings", /Бренд/.test(steps[1]) && /Артикул/.test(steps[1]) && /Серийный номер/.test(steps[1]), steps[1]);
    check("guide: says which rows add a piece to Stock and which wait for Colibri", /Colibri/.test(steps[3]) && /adds it to Stock when its design is already in the Catalogue/.test(steps[3]) && /waits/.test(steps[3]), steps[3]);
    const cols = await page.$$eval("#imp-guide-cols tbody tr", (rs) => rs.map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, " ").trim())));
    const ours = await page.evaluate(() => UPLOAD_OURS.map((c) => c[0]));
    check("guide: one row for each of our 24 columns, in file order, with its letter", cols.length === 24 && cols.map((c) => c[1]).join("|") === ours.join("|")
      && cols[0][0] === "AL" && cols[18][0] === "BD" && cols[19][1] === "Статус" && cols[23][0] === "BI", cols.map((c) => c[0] + " " + c[1]).join("|"));
    check("guide: says what a status means, that a row without a serial needs its shipment, and that a new design needs a category",
      /В пути/.test(rules0) && /Поставка/.test(rules0) && /serial/i.test(rules0) && /Категория/.test(rules0) && /created/.test(rules0), rules0);
    check("guide: every column says what to write and gives an example", cols.every((c) => c.length === 4 && c[2].length > 8 && c[3].length > 0), JSON.stringify(cols.find((c) => !(c.length === 4 && c[2].length > 8 && c[3].length > 0))));
    check("guide: the formats the server checks are stated", /10 digits/.test(cols[0][2]) && /17 digits/.test(cols[1][2]) && /date/i.test(cols[5][2]) && /date/i.test(cols[7][2]));
    const rules = norm(await page.textContent("#imp-guide-rules"));
    check("guide: the rules: TBD, never overwrites, one error stops the file", /TBD/.test(rules) && /never overwrit/i.test(rules) && /nothing is loaded/i.test(rules), rules);
    check("guide 768: no sideways scroll", await noHScroll(page));
    await shot(page, "g01-import-guide");
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-rows");
    check("guide: an open guide closes once a file is previewed, still there to open", await page.$eval("#imp-guide", (d) => d.open === false));
    await page.click("#imp-guide > summary");
    check("guide: opens again on a click, and the preview stays", await page.evaluate(() => document.querySelector("#imp-guide").open && !!document.querySelector("#imp-rows")));
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Как заполнить/.test(document.querySelector("#imp-guide > summary").textContent));
    const ru = await page.$$eval("#imp-guide-cols tbody tr", (rs) => rs.map((r) => r.cells[2].textContent.trim()));
    check("guide RU: the steps and every column note are in Russian", ru.length === 24 && ru.every((t) => /[а-яё]/i.test(t)) && /Скачайте/.test(await page.textContent("#imp-guide-steps")), ru.find((t) => !/[а-яё]/i.test(t)));
    check("guide: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("import: upload file with preview", async () => {
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await settled(page);
    const tabs = () => page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim()));
    check("import: a tab for a login that can change stock", (await tabs()).join() === "Pieces,Review 5,Colibri 5,Import", (await tabs()).join());
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    check("import: says what the file is; nothing previewed yet", /A–AK/.test(await page.textContent("#imp-help")) && !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")));
    // the template: Colibri's 37 headings in order, then ours; and the page reads its own file back
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#imp-template")]);
    const tpl = path.join(require("os").tmpdir(), "stock-template-" + process.pid + ".xlsx");
    await dl.saveAs(tpl);
    check("template: file name", dl.suggestedFilename() === "Delardi_upload_template_v1.xlsx", dl.suggestedFilename());
    const head = await page.evaluate(async (b64) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return (await kitXlsxRead(u.buffer))[0]; }, fs.readFileSync(tpl).toString("base64"));
    check("template: 37 Colibri headings then 24 of ours", head.length === 61 && head[0] === "Бренд" && head[3] === "Серийный номер" && head[19] === "Штрих Код" && head[36] === "Путь для сайта"
      && head[37] === "Код ТН ВЭД" && head[38] === "ИКПУ" && head[44] === "Дата прихода" && head[55] === "Магазин", head.length + " " + head.slice(35, 40).join("|"));
    check("template: Статус, Поставка, Дата отгрузки, Название модели, Коллекция after the existing ones", head.slice(56).join("|") === "Статус|Поставка|Дата отгрузки|Название модели|Коллекция", head.slice(56).join("|"));
    const z = require("child_process").spawnSync("python3", ["-m", "zipfile", "-t", tpl], { encoding: "utf8" });
    check("template: a valid workbook archive", z.status === 0, (z.stderr || z.stdout || "").trim());
    // a good file
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-rows");
    const sent = mock.calls.filter((c) => c.action === "import").pop();
    check("preview: asked as a preview, with the file name", sent.apply === false && sent.file_name === "upload_ok.xlsx" && sent.rows.length === 3, JSON.stringify({ a: sent.apply, n: sent.rows.length }));
    const r0 = sent.rows[0];
    check("read: row numbers are the sheet's; the empty row is skipped", sent.rows.map((r) => r.row).join() === "2,4,5");
    check("read: Colibri cells by heading, numbers as numbers, zero kept, blanks left out", r0.colibri["Бренд"] === "Zz Atelier" && r0.colibri["Цена оригинального инвойса"] === 875.5
      && r0.colibri["Коэф-т 1"] === 2.31 && r0.colibri["НДС"] === 0 && !("Состав" in r0.colibri) && Object.keys(r0.colibri).length === 9, JSON.stringify(r0.colibri));
    check("read: our columns by key; a date cell and a typed 14.10.2026 both become 2026-10-14; TBD passes through", r0.extra.hs_code === "7113190000" && r0.extra.ikpu === "TBD"
      && r0.extra.invoice_date === "2026-10-01" && r0.extra.arrival_date === "2026-10-14" && r0.extra.metal_purity === "750" && r0.extra.name_uz === "Uzuk"
      && sent.rows[2].extra.arrival_date === "2026-10-14" && !("store" in r0.extra), JSON.stringify(r0.extra));
    const cards = () => page.$$eval("#imp-summary .imp-card", (ns) => ns.map((n) => n.querySelector(".lbl").textContent.trim() + "=" + n.querySelector(".tc-n").textContent.trim()).join());
    check("preview: the four counts", (await cards()) === "Will update=2,No change=0,Waiting for the piece=1,Errors=0", await cards());
    const rows = () => page.$$eval("#imp-rows tbody tr", (ns) => ns.map((n) => ({ cls: n.className, cells: [n.querySelector(".imp-n"), n.querySelector(".imp-p .item"), n.querySelector(".imp-p .serial")].map((c) => c.textContent.trim()), tag: n.querySelector(".tag").textContent.trim(),
      msgs: [...n.querySelectorAll(".imp-msg")].map((m) => m.textContent.replace(/\s+/g, " ").trim()) })));
    let rs = await rows();
    check("preview: one line per row with its sheet row, brand and reference, and serial", rs.length === 3 && rs[0].cells.join("|") === "2|Zz Atelier · ZZ-AT-0100|ZZ.00.10001" && rs[2].cells[0] === "5", JSON.stringify(rs[0].cells));
    check("preview: what an update changes, in words", rs[0].tag === "Will update" && rs[0].msgs[0] === "9 Colibri fields · arrival document: new · brand barcode · HS code · item details", rs[0].msgs.join(" / "));
    check("preview: a value that differs from the one on file is reported, not overwritten", rs[1].msgs.some((m) => m === "Supplier differs from the arrival document on file (Older Supplier); kept."), rs[1].msgs.join(" / "));
    check("preview: a serial not in stock waits", rs[2].tag === "Waiting for the piece" && /kept and applied when the piece arrives from Colibri/.test(rs[2].msgs[0]));
    check("preview: the button says how many rows load", (await page.textContent("#imp-apply")).trim() === "Load 3 rows");
    // a row's serial opens the piece
    await page.click("#imp-rows tbody tr:first-child [data-piece]");
    await page.waitForSelector("#pc-title");
    const impId = mock.pieces.find((x) => x.serial === "ZZ.00.10001").piece_id;
    check("preview: the serial opens the piece's page", /ZZ\.00\.10001/.test(await page.textContent("#piece-page")) && await page.evaluate((i) => location.hash === "#/piece/" + i, impId));
    await back(page);
    check("preview: Back comes back to the import as it was, the serial focused", await page.evaluate((i) => location.hash === "#/import" && document.querySelectorAll("#imp-rows tbody tr").length === 3
      && document.activeElement === document.querySelector('#imp-rows [data-piece="' + i + '"]'), impId));
    // Russian
    await page.evaluate(() => setLang("ru"));
    await page.waitForSelector("#imp-rows");
    rs = await rows();
    check("ru: tab, counts, result words", (await tabs())[3] === "Импорт" && /Будет обновлено=2/.test(await cards()) && rs[0].tag === "Будет обновлено" && /полей Colibri: 9/.test(rs[0].msgs[0])
      && (await page.textContent("#imp-apply")).trim() === "Загрузить строк: 3", rs[0].msgs[0]);
    await page.evaluate(() => setLang("en"));
    // load
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-done");
    const ap = mock.calls.filter((c) => c.action === "import").pop();
    check("load: the same rows are sent with apply", ap.apply === true && ap.rows.length === 3 && ap.file_name === "upload_ok.xlsx");
    check("load: says what happened; the preview is gone", (await page.textContent("#imp-done")).trim() === "Loaded: 2 updated, 1 waiting for their pieces." && !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")));
    await page.waitForSelector("#imp-waiting-rows tbody tr");
    check("load: the waiting rows are announced with a way to check", /Rows from earlier files waiting for their pieces: 1/.test(await page.textContent("#imp-waiting")) && !!(await page.$("#imp-check")));
    // the waiting rows are listed: which piece, from which file, loaded by whom
    const wait = await page.$$eval("#imp-waiting-rows tbody tr", (rs) => rs.map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, " ").trim())));
    const pend = ap.rows.find((r) => !mock.pieces.some((q) => q.serial.toUpperCase() === String(r.colibri["Серийный номер"]).toUpperCase()));
    check("waiting: one row with brand, serial, reference, file and who loaded it", wait.length === 1 && wait[0][0] === pend.colibri["Бренд"] + " · " + pend.colibri["Артикул"] + pend.colibri["Серийный номер"]
      && wait[0][1] === "upload_ok.xlsx" && /Stock Manager/.test(wait[0][2]) && wait[0][3] === "Remove", JSON.stringify(wait));
    // Check now when nothing has arrived says so, instead of "applied to 0"
    await page.click("#imp-check");
    await page.waitForFunction(() => /Checked/.test((document.querySelector("#imp-done") || {}).textContent || ""));
    check("waiting: Check now with nothing arrived says none is in stock yet", (await page.textContent("#imp-done")).trim() === "Checked: none of the waiting pieces is in stock yet." && (await page.$$("#imp-waiting-rows tbody tr")).length === 1);
    // a row loaded by mistake can be removed
    await page.click("#imp-waiting-rows .imp-remove");
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("waiting: Remove asks first and names the piece", (await page.textContent(CF)).includes(String(pend.colibri["Серийный номер"])));
    const wi = await cfInfo(page);
    check("waiting: the kit's confirm, Remove on a primary button as before, Cancel focused", /^Remove the waiting row for /.test(wi.title) && wi.ok === "Remove" && wi.primary && wi.focus &&
      /will not be applied when the piece arrives\. Nothing in stock changes\./.test(wi.text), JSON.stringify(wi));
    await no(page);
    check("waiting: Cancel removes nothing", mock.calls.filter((c) => c.action === "import_remove").length === 0 && (await page.$$("#imp-waiting-rows tbody tr")).length === 1);
    await page.click("#imp-waiting-rows .imp-remove");
    await page.waitForSelector(CF + " [data-kit-ok]");
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#imp-waiting"));
    const rm = mock.calls.filter((c) => c.action === "import_remove").pop();
    check("waiting: Remove sends the row's keys and the block goes", rm && typeof rm.brand_key === "string" && rm.serial_key === String(pend.colibri["Серийный номер"]).toUpperCase()
      && /Removed/.test(await page.textContent("#imp-done")), JSON.stringify(rm));
    // put it back for the checks below
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-waiting-rows tbody tr");
    // the same file again: nothing to load
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-rows");
    check("again: already on file, and no Load button", (await cards()) === "Will update=0,No change=2,Waiting for the piece=1,Errors=0" && (await page.textContent("#imp-apply")).trim() === "Load 1 rows");
    // a file with errors cannot be loaded
    await page.setInputFiles("#imp-file", FX("upload_errors.xlsx"));
    await page.waitForSelector("#imp-blocked");
    rs = await rows();
    check("errors: counted, and no Load button", /Errors=5/.test(await cards()) && !(await page.$("#imp-apply")) && /Nothing is loaded while a row is in error/.test(await page.textContent("#imp-blocked")), await cards());
    check("errors: a serial twice in the file (case and brand spelling ignored)", rs[0].msgs.join() === "This serial number is in the file more than once." && rs[1].msgs.join() === rs[0].msgs.join());
    check("errors: a serial that is already on another reference", rs[2].msgs.join() === "This serial number is already on a piece with another reference (ZZ-AT-0100).", rs[2].msgs.join());
    check("errors: HS code and date formats", rs[3].msgs.join("|") === "HS code must be 10 digits.|Arrival date: not a date. Write it as 14.10.2026.", rs[3].msgs.join("|"));
    check("errors: a row without brand, serial or reference", rs[4].msgs.join("|") === "No brand.|No serial number.|No reference." && rs[4].cells.slice(1).join() === "—,Serial: —", rs[4].msgs.join("|"));
    check("errors: the rows are marked", rs.every((r) => r.tag === "Error" && /imp-error/.test(r.cls)));
    // wrong files
    await page.setInputFiles("#imp-file", FX("upload_wrong_headings.xlsx"));
    await page.waitForSelector("#imp-err");
    check("wrong headings: names the missing Colibri headings, asks the server nothing", (await page.textContent("#imp-err .err-t")).trim() === "These Colibri headings are missing: Артикул, Серийный номер" && !(await page.$("#imp-rows")));
    const before = mock.calls.filter((c) => c.action === "import").length;
    await page.setInputFiles("#imp-file", FX("not_a_workbook.xlsx"));
    await page.waitForFunction(() => /must be an \.xlsx/.test((document.querySelector("#imp-err") || {}).textContent || ""));
    check("not a workbook: says so", mock.calls.filter((c) => c.action === "import").length === before);
    // a server failure on load keeps the preview
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    mock.failNext = "import";
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-err");
    check("load failure: the error shows and the preview stays for another try", !!(await page.$("#imp-rows")) && !!(await page.$("#imp-apply")) && !(await page.$("#imp-done")));
    check("load failure: a fault of the service is not a refusal, so it is not clear whether the file was loaded", (await page.textContent("#imp-err .err-h")) === "Not clear whether the file was loaded." && /^Something went wrong on the server\. If you choose the file again/.test(await page.textContent("#imp-err .err-t")), await page.textContent("#imp-err"));
    // Codex on #18: an answer for an earlier file never replaces the current one
    mock.delay.import = 900;
    await page.setInputFiles("#imp-file", FX("upload_errors.xlsx"));
    await page.waitForFunction(() => /Checking/.test((document.querySelector("#imp-busy") || {}).textContent || ""));
    await page.waitForTimeout(150);                 // the first file's request is out and held
    mock.delay.import = 0;
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.waitForTimeout(1200);
    check("stale answer: the later file's preview stays", (await page.textContent("#imp-file-name")).trim() === "File: upload_ok.xlsx" && !(await page.$("#imp-blocked")) && /Errors=0/.test(await cards()), await cards());
    delete mock.delay.import;
    // Codex on #18: a lock clears the file and its preview
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("lock: nothing of the file is left behind the card", !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")));
    await login(page, "demo");
    await page.waitForSelector("#imp-template");
    check("lock: the next person finds no file, no preview and no Load", !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")) && !(await page.$("#imp-file-name")));
    // the piece page shows what the file said about the item
    await openId(page, mock.pieces[0].piece_id);
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-details .pc-fact");
    const det = await page.$$eval("#pc-details .pc-fact", (ns) => ns.map((n) => n.querySelector("dt").textContent.trim() + "=" + n.querySelector("dd").textContent.trim()).join());
    check("piece: item details from the upload file", det === "Category=Ring,Metal=White gold,Metal purity=750,Name (Uzbek)=Uzuk", det);
    check("import: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the manage right: no tab, no screen, and the API refuses
    const t = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(t.page);
    check("rights: no Import tab without the manage right", !(await t.page.$("#tab-import")));
    await t.page.evaluate(() => { location.hash = "#/import"; });
    await t.page.waitForTimeout(300);
    check("rights: the address alone opens the list, not the import", !(await t.page.$("#screen-import")) && !!(await t.page.$("#rows")));
    const tk = mock.signIn("look").token;
    const refused = mock.handle({ action: "import", token: tk, rows: [{ row: 2, colibri: {}, extra: {} }], apply: true });
    check("rights: the API refuses an import without the manage right", refused[0] === 403, JSON.stringify(refused));
    await t.ctx.close();
  });

  // A load that failed: "not loaded" only when the service itself refused it (4xx, in its own words); after a fault, or without
  // its answer, nobody knows.
  await run("import: what a failed load says", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    await page.setInputFiles("#imp-file", path.join(__dirname, "fixtures", "upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    // the next load gets this: "down" (no connection), "hang" (no answer in time), or [status, body]
    const answer = (how) => page.evaluate((how) => { const real = window.__fetch || (window.__fetch = window.fetch);
      window.fetch = async (u, o) => { if (!/"apply":true/.test(String(o && o.body))) return real(u, o);
        if (how === "down") throw new TypeError("Failed to fetch");
        if (how === "hang") return new Promise((_, no) => o.signal.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))));
        return new Response(how[1], { status: how[0] }); };
      window.__API_TIMEOUT_MS = how === "hang" ? 400 : undefined; }, how);
    const said = async (how, lang) => {
      await page.evaluate((l) => setLang(l), lang);
      await answer(how);
      await page.click("#imp-apply"); await yes(page);
      await page.waitForFunction(() => !S.imp.busy && document.querySelector("#imp-err"));
      const t = await page.evaluate(() => [document.querySelector("#imp-err .err-h").textContent, document.querySelector("#imp-err .err-t").textContent, !!document.querySelector("#imp-apply:not([disabled])"), document.querySelectorAll(".err-panel").length]);
      return t;
    };
    const refusal = (n, error) => [n, JSON.stringify({ error })];
    const EN = "If you choose the file again, the pieces already loaded show “No change”.", NOT = "The file was not loaded.", WHO = "Not clear whether the file was loaded.";
    const cases = [
      ["no connection", "down", WHO, "No connection. Check the Wi-Fi and try again. " + EN],
      ["no answer in time", "hang", WHO, "The server did not answer. Try again. " + EN],
      ["a gateway's 504, not the service's answer", [504, "upstream timed out"], WHO, "Request failed (504). " + EN],
      ["a gateway's 413, without the service's sentence", [413, "<html>too large</html>"], WHO, "Request failed (413). " + EN],
      ["an answer that cannot be read", [200, "<html>"], WHO, "The server did not answer. Try again. " + EN],
      ["the service's fault", refusal(500, "Something went wrong on the server."), WHO, "Something went wrong on the server. " + EN],
      ["rows that are in error by now", refusal(409, "The file has 2 row(s) with errors. Nothing was loaded: fix them and upload again."), NOT, "Rows with errors: 2. Stock has changed since the check: choose the file again."],
      ["a design no longer clear", refusal(409, 'Row 7: the design the preview found cannot be told now ({"a": 1}). Nothing was loaded: upload again.'), NOT, "Row 7: its design is no longer clear. Stock has changed since the check: choose the file again."],
      ["too many rows", refusal(413, "The file has more than 2 000 rows. Split it."), NOT, "The file has more than 2 000 rows. Split it."],
      ["a cell that cannot be read", refusal(400, "A row of the file has a cell that cannot be read."), NOT, "A row of the file has a cell that cannot be read."],
      ["a file that is too large", refusal(413, "Too large."), NOT, "Too large."]];
    for (const [name, how, head, text] of cases) {
      const t = await said(how, "en");
      check("failed load, " + name + ": " + (head === NOT ? "not loaded" : "not clear") + ", why, and Load still there", t[0] === head && t[1] === text && t[2] && t[3] === 1, JSON.stringify(t));
      const ru = await said(how, "ru");
      check("failed load RU, " + name, ru[0] === (head === NOT ? "Файл не загружен." : "Неясно, загрузился ли файл.") && /[а-яё]/i.test(ru[1]) && !/[a-z]/i.test(ru[1].replace("Wi-Fi", "")), JSON.stringify(ru));
    }
    check("failed load: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // What happened is on the screen, under the pinned row: also on a small phone, where the file's own button is far down the page.
  await run("import: what happened is in sight", async () => {
    const FX = (n) => path.join(__dirname, "fixtures", n);
    for (const [w, h, lang] of [[360, 640, "ru"], [390, 664, "ru"], [360, 640, "en"], [1024, 768, "ru"]]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { hash: "#/import" });
      const L = `in sight ${w} ${lang}`;
      await page.waitForSelector("#imp-file", { state: "attached" });
      await page.evaluate((l) => setLang(l), lang);
      await page.waitForFunction(() => S.imp && S.imp.waiting !== null);
      // top and bottom of it between the pinned row and the foot of the window
      const seen = (sel) => page.evaluate((sel) => { const n = document.querySelector(sel); if (!n) return "none"; const r = n.getBoundingClientRect(), p = document.querySelector("#app > .top").getBoundingClientRect().bottom;
        return r.top >= p - 0.5 && r.bottom <= innerHeight + 0.5 ? "yes" : [Math.round(p), Math.round(r.top), Math.round(r.bottom), innerHeight].join(); }, sel);
      const at = () => page.evaluate(() => document.activeElement.id);
      const down = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      mock.delay.import = 500;
      await page.focus("#imp-file");
      await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
      await page.waitForFunction(() => S.imp.busy === "Checking…"); await page.waitForTimeout(60);
      check(L + ": Checking…", (await seen("#imp-busy")) === "yes", await seen("#imp-busy"));
      await page.waitForSelector("#imp-apply"); await page.waitForTimeout(60);
      check(L + ": the checked file, its name and its counts, the focus where it was", (await seen("#imp-file-name")) === "yes" && (await seen("#imp-summary")) === "yes" && (await at()) === "imp-file", [await seen("#imp-file-name"), await seen("#imp-summary"), await at()].join(" | "));
      // a load that fails, from its button
      const load = async () => { await page.$eval("#imp-apply", (n) => n.scrollIntoView({ block: "center" })); await page.click("#imp-apply"); await yes(page); await page.waitForFunction(() => S.imp.busy === "Loading…"); await page.waitForTimeout(60); };
      mock.failNext = "import";
      await load();
      check(L + ": Loading…", (await seen("#imp-busy")) === "yes", await seen("#imp-busy"));
      await page.waitForSelector("#imp-err"); await page.waitForTimeout(60);
      check(L + ": the load's error, the focus on this screen's button", (await seen("#imp-err")) === "yes" && (await at()) === "imp-file", [await seen("#imp-err"), await at()].join(" | "));
      await load();
      await page.waitForSelector("#imp-done"); await page.waitForTimeout(400);
      check(L + ": the load's result, also after the waiting rows came", (await seen("#imp-done")) === "yes" && (await at()) === "imp-file", [await seen("#imp-done"), await at()].join(" | "));
      delete mock.delay.import;
      await page.setInputFiles("#imp-file", FX("upload_errors.xlsx")); await page.waitForSelector("#imp-blocked"); await page.waitForTimeout(60);
      check(L + ": a file with errors", (await seen("#imp-summary")) === "yes", await seen("#imp-summary"));
      await down();
      await page.setInputFiles("#imp-file", FX("not_a_workbook.xlsx")); await page.waitForSelector("#imp-err"); await page.waitForTimeout(60);
      check(L + ": a file that cannot be read", (await seen("#imp-err")) === "yes", await seen("#imp-err"));
      // the rows that wait: Check now, Remove
      await page.waitForFunction(() => !S.imp.busy);
      if (await page.$("#imp-waiting")) {
        await down(); await page.click("#imp-check"); await page.waitForSelector("#imp-done"); await page.waitForTimeout(60);
        check(L + ": what Check now found", (await seen("#imp-done")) === "yes", await seen("#imp-done"));
        await down(); await page.click("#imp-waiting-rows tbody tr:last-child .imp-remove"); await yes(page); await page.waitForFunction(() => /Removed|удалена/.test((document.querySelector("#imp-done") || {}).textContent || "")); await page.waitForTimeout(60);
        check(L + ": what Remove did", (await seen("#imp-done")) === "yes", await seen("#imp-done"));
      } else check(L + ": rows wait", false);
      check(L + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // The keyboard: Choose a file is reached by Tab and shows its ring; a step that redraws the page does not throw the focus away.
  await run("import: the keyboard", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    await page.waitForFunction(() => S.imp && S.imp.waiting === 0);
    await page.focus("#imp-template");
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => { const f = document.querySelector("#imp-file"), l = document.querySelector("#imp-pick-label"), a = f.getBoundingClientRect(), b = l.getBoundingClientRect(), c = getComputedStyle(l);
      return { on: document.activeElement === f, name: f.labels[0] === l, same: Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1 && a.height >= 44 && a.width >= 44, ring: c.outlineStyle + " " + c.outlineWidth }; });
    check("keyboard: Tab from the template reaches Choose a file, as large as its button, with the ring on it", at.on && at.name && at.same && at.ring === "solid 2px", JSON.stringify(at));
    const [byKey] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Space")]);
    check("keyboard: Space opens the file box", !!byKey);
    const [byTap] = await Promise.all([page.waitForEvent("filechooser"), page.click("#imp-pick-label")]);
    await page.focus("#imp-file");
    await byTap.setFiles(path.join(__dirname, "fixtures", "upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    check("keyboard: a tap opens it too, and after the check the focus is still on it", await page.evaluate(() => document.activeElement.id === "imp-file"));
    await page.focus("#imp-apply");
    await page.keyboard.press("Enter");
    await yes(page);
    await page.waitForSelector("#imp-waiting-rows");
    check("keyboard: after a load, with its button gone, the focus is on Choose a file", await page.evaluate(() => document.activeElement.id === "imp-file"), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 80)));
    const order = await page.evaluate(() => ["#imp-done", "#imp-waiting", "#imp-guide"].map((s) => document.querySelector(s).getBoundingClientRect().top));
    check("after a load: what happened, then the waiting rows, then the guide", order[0] < order[1] && order[1] < order[2], order.join());
    await page.focus("#tab-import");
    await page.evaluate(() => importRedraw());
    check("keyboard: a redraw leaves the focus on the tab that had it", await page.evaluate(() => document.activeElement.id === "tab-import"));
    check("keyboard: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The look (guideline v4): frames, headline numbers, three tables that fold by their frame's width.
  await run("import look", async () => {
    const MIST = "rgb(211, 220, 233)", CARD = "rgb(238, 241, 247)", CLEAR = "rgba(0, 0, 0, 0)", ALERT = "rgb(140, 47, 47)";
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    // what sticks out of the page or of its own box, and what is to tap and under 44 px
    const badFit = () => page.evaluate(() => {
      const o = [], root = document.documentElement;
      if (root.scrollWidth > window.innerWidth) o.push("page " + root.scrollWidth);
      for (const n of document.querySelectorAll("#main *")) {
        if (!n.getClientRects().length || n.closest(".sr-only")) continue;
        const b = n.getBoundingClientRect(), name = n.tagName + "#" + n.id + "." + n.className;
        if (b.left < -0.5 || b.right > window.innerWidth + 0.5) o.push(name + " to " + Math.round(b.right));
        if (n.clientWidth && n.scrollWidth > n.clientWidth + 1 && !n.matches("input")) o.push(name + " holds " + n.scrollWidth + " in " + n.clientWidth);
        if (n.matches("button, input, summary, label") && (b.height < 43.99 || b.width < 43.99)) o.push(name + " " + Math.round(b.width) + "x" + Math.round(b.height));
      }
      return [...new Set(o)].slice(0, 6);
    });
    // a table: is it one, and the ground of its first rows
    const table = (sel) => page.$eval(sel, (t) => ({ head: !!t.tHead.getClientRects().length, room: Math.round(t.closest(".frame").clientWidth - parseFloat(getComputedStyle(t.closest(".frame")).paddingLeft) * 2),
      tint: [...t.tBodies[0].rows].slice(0, 4).map((r) => getComputedStyle(r).backgroundColor), mist: getComputedStyle(t.tHead.rows[0].cells[0]).backgroundColor }));
    const WIDTHS = [360, 390, 599, 600, 674, 675, 720, 768, 900, 1024, 1280, 1850];
    // the three screens: [name, how it is reached, its table, the width of the frame up to which it is blocks]
    const screens = [
      ["file", async () => { await page.setInputFiles("#imp-file", FX("upload_errors.xlsx")); await page.waitForSelector("#imp-blocked"); }, "#imp-rows", 600],
      ["waiting", async () => { await page.setInputFiles("#imp-file", FX("upload_ok.xlsx")); await page.waitForSelector("#imp-apply"); await page.click("#imp-apply"); await yes(page); await page.waitForSelector("#imp-waiting-rows"); }, "#imp-waiting-rows", 640],
      ["guide", async () => { await page.click("#imp-guide > summary"); await page.waitForSelector("#imp-guide-cols"); }, "#imp-guide-cols", 640]];
    for (const [name, go, sel, limit] of screens) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await go();
      await page.mouse.move(0, 0);                    // no row under the pointer
      for (const l of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), l);
        for (const w of WIDTHS) {
          await page.setViewportSize({ width: w, height: 900 });
          const bad = await badFit(), t = await table(sel);
          check("import look " + w + " " + l + ", " + name + ": nothing cut off, 44 px, " + (t.room > limit ? "a table" : "blocks") + ", every second row tinted",
            !bad.length && t.head === (t.room > limit) && (!t.head || t.mist === MIST) && t.tint.every((c, i) => c === (i % 2 ? CARD : CLEAR)), JSON.stringify([bad, t]));
        }
      }
      if (name === "file") {
        await page.evaluate(() => setLang("en"));
        const seen = async (w) => { await page.setViewportSize({ width: w, height: 740 });
          return page.$$eval("#imp-rows tbody tr", (rs) => rs.map((r) => { const g = (n) => n.getBoundingClientRect(), p = g(r.querySelector(".imp-p")), n = g(r.querySelector(".imp-n")), t = g(r.querySelector(".tag")), m = [...r.querySelectorAll(".imp-msg")].map(g);
            return { under: t.top >= p.bottom && t.top - p.bottom < 24, left: Math.abs(t.left - p.left) < 1, msg: m.length > 0 && m.every((x) => x.top >= t.bottom - 1 && x.right <= window.innerWidth && x.width > 100), nr: Math.abs(n.top - p.top) < 6 && n.left > p.right - 1 }; })); };
        for (const w of [360, 390, 600]) { const s = await seen(w); check("import look " + w + ": each error stands under its piece, whole, with the row's number beside the name", s.length === 5 && s.every((x) => x.under && x.left && x.msg && x.nr), JSON.stringify(s)); }
        await page.setViewportSize({ width: 1280, height: 900 });
        const num = await page.evaluate(() => ["update", "error"].map((k) => { const c = document.querySelector("#imp-n-" + k), n = getComputedStyle(c.querySelector(".tc-n")); return [n.fontFamily.includes("Palatino"), parseFloat(n.fontSize), n.color, getComputedStyle(c.querySelector(".lbl")).color].join("|"); }));
        check("import look: the counts are headline numbers in the serif, errors in the alert colour", num[0] === "true|32|rgb(0, 26, 74)|rgb(91, 100, 120)" && num[1] === "true|32|" + ALERT + "|" + ALERT, num.join(" "));
        const fr = await page.$$eval("#screen-import > .frame", (ns) => ns.map((n) => { const c = getComputedStyle(n); return n.id + " " + [c.borderTopWidth, c.borderTopColor, c.borderLeftWidth, c.borderLeftColor].join("/"); }).join());
        check("import look: the guide and the file stand in a frame each", fr === ["imp-guide", "imp-preview"].map((i) => i + " 3px/rgb(8, 41, 102)/1px/rgb(143, 168, 204)").join(), fr);
      }
    }
    // no error: the count is not in the alert colour; a long file name and a long serial stay inside
    await page.evaluate(() => { setLang("en"); const n = "Zz_" + "long".repeat(30); S.imp.file = n + ".xlsx"; S.imp.rows = [];
      S.imp.res = { summary: { update: 1234, same: 0, pending: 0, error: 0 }, rows: [{ row: 2000, status: "pending", serial: "ZZ" + "0123456789".repeat(5), brand: "Zz Watchmaker of the very long name", article: "ZZ-" + "ABCDEFGH".repeat(5) }] }; importRedraw(); });
    await page.waitForSelector("#imp-preview");
    check("import look: no error, no alert colour", (await page.$eval("#imp-n-error .tc-n", (n) => getComputedStyle(n).color)) !== ALERT);
    for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 900 }); const bad = await badFit(); check("import look " + w + ": a long file name, serial and reference stay inside", !bad.length, bad.join(" | ")); }
    check("import look: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a value the server leaves empty is the page's own dash in the import result, never the word "null"
  await run("import: no null in the result", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    await page.evaluate(() => {
      S.imp.file = "zz.xlsx";
      S.imp.res = { summary: { update: 1, same: 0, pending: 0, error: 0, create: 2, to_order: 1 }, rows: [
        { row: 2, status: "update", piece_id: "p1", serial: "ZZ1", brand: "Zz Brand", article: "ZZ-1", price: { old: null, new: 5000 }, arrives: false,
          changes: { colibri_new: 0, colibri_changed: 0, details: 0, receipt: null, brand_code: false, hs_code: false, ikpu: false },
          warnings: [{ code: "hs_differs", on_file: null }, { code: "ikpu_differs", on_file: undefined }, { code: "receipt_differs", field: "supplier", on_file: null }] },
        { row: 3, status: "create", serial: null, brand: null, article: null, new_brand: true, new_design: true, price_uzs: null, state: "in_transit", serial_pending: true },
        { row: 4, status: "order", serial: "", brand: null, article: "ZZ-4", new_brand: true, order_price_uzs: null, order_sizes: null },
        { row: 5, status: "error", serial: "ZZ5", brand: "Zz Brand", article: "ZZ-5", errors: [{ code: "serial_other_reference", on_file: null }] },
      ] };
      S.imp.rows = [];
      importRedraw();
    });
    await page.waitForSelector("#imp-rows");
    const txt = await page.$eval("#screen-import", (n) => n.textContent);
    check("import result: a missing value never prints as \"null\" or \"undefined\"", !/null|undefined/.test(txt), (txt.match(/.{20}(null|undefined).{20}/) || [""])[0]);
    const warn = await page.$$eval("#imp-rows .imp-msg", (ns) => ns.map((n) => n.textContent));
    check("import result: the empty value is the dash the page uses for empty cells", warn.some((m) => /differs from the one on file \(—\)/.test(m)), warn.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------------------- upload creates pieces and sets prices (one register)
  await run("import: new pieces and prices", async () => {
    mock.reset();
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    const n0 = mock.pieces.length, old0 = mock.pieces[0].price_uzs;
    await page.setInputFiles("#imp-file", FX("upload_new.xlsx"));
    await page.waitForSelector("#imp-rows");
    const cards = await page.$$eval("#imp-summary .imp-card", (ns) => ns.map((n) => n.querySelector(".lbl").textContent.trim() + "=" + n.querySelector(".tc-n").textContent.trim()).join());
    check("new: a New pieces count joins the others", cards === "New pieces=1,Will update=2,No change=0,Waiting for the piece=0,Errors=0", cards);
    const rs = await page.$$eval("#imp-rows tbody tr", (ns) => ns.map((n) => ({ cls: n.className, tag: n.querySelector(".tag").textContent.trim(), msgs: [...n.querySelectorAll(".imp-msg")].map((m) => m.textContent.replace(/\s+/g, " ").trim()) })));
    const shelf = await page.evaluate(() => fmtMoney(Math.round(2124.5 * 12500)));
    check("new: the row of a new serial says the piece will be added, with its price at the shelf rate", rs[2].tag === "New piece" && rs[2].cls === "imp-create"
      && rs[2].msgs[0] === "Will be added to Stock." && rs[2].msgs[1] === "Retail price " + shelf + ".", JSON.stringify(rs[2]));
    const was = await page.evaluate((n) => fmtUZS(n), old0), now = await page.evaluate(() => fmtMoney(8000 * 12500));
    check("new: a held piece with another price shows old → new first", rs[0].tag === "Will update" && rs[0].msgs[0] === "Retail price " + was + " → " + now + ".", JSON.stringify(rs[0].msgs));
    check("new: a row with no price says nothing about price", !rs[1].msgs.some((m) => /Retail price/.test(m)));
    check("new: the button counts the new piece", (await page.textContent("#imp-apply")).trim() === "Load 3 rows");
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-done");
    check("new: says what happened, the added piece first", (await page.textContent("#imp-done")).trim() === "Loaded: 1 added, 2 updated, 0 waiting for their pieces.", await page.textContent("#imp-done"));
    const added = mock.pieces.find((p) => p.serial === "ZZ.NEW.99001");
    check("new: the piece is in Stock with its price, and the held piece is repriced", mock.pieces.length === n0 + 1 && added && added.state === "in_stock" && added.price_uzs === 26556250 && mock.pieces[0].price_uzs === 100000000,
      JSON.stringify({ n: mock.pieces.length - n0, p: added && added.price_uzs, r: mock.pieces[0].price_uzs }));
    await page.evaluate(() => setLang("ru"));
    await page.setInputFiles("#imp-file", FX("upload_new.xlsx"));
    await page.waitForSelector("#imp-rows");
    check("new RU: nothing left to add or reprice the second time", !(await page.$("#imp-n-create")) && !/Розничная цена/.test(await page.textContent("#imp-rows")));
    await ctx.close();
    check("new: no script errors", errors.length === 0, errors.join(" | "));

    const bad = mock.handle({ action: "import", token: mock.signIn("demo").token, file_name: "x.xlsx",
      rows: [{ row: 2, colibri: { "Бренд": "Zz Atelier", "Артикул": "ZZ-AT-0100", "Серийный номер": "ZZ.NEW.99002", "Цена продажи, долл": "abc" }, extra: {} }] })[1];
    check("new: a price that is not a number is an error line", bad.rows[0].status === "error" && bad.rows[0].errors.some((e) => e.code === "bad_price"));
  });

  await run("import: status, in transit, new designs", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    // only Бренд, Артикул and Статус = В пути: sent, though its serial cell is empty (the heading is there)
    await page.setInputFiles("#imp-file", await makeUpload(page, "transit_bare.xlsx", [{ "Бренд": "Zz Atelier", "Артикул": "ZZ-AT-0101", "Статус": "В пути" }]));
    await page.waitForSelector("#imp-rows");
    let sent = mock.calls.filter((c) => c.action === "import").pop();
    check("transit: a row with only brand, reference and В пути is sent, without a serial", !(await page.$("#imp-err")) && sent && sent.rows.length === 1
      && sent.rows[0].extra.status === "В пути" && !("Серийный номер" in sent.rows[0].colibri) && sent.rows[0].colibri["Артикул"] === "ZZ-AT-0101", JSON.stringify(sent && sent.rows));
    let rs = await impRows(page);
    check("transit: without a shipment the row says what is missing", rs[0].tags[0] === "Error" && rs[0].msgs.join() === "A piece in transit without a serial number needs its shipment (Поставка).", rs[0].msgs.join("|"));

    // a full file: a new design of a new brand in transit without a serial, and a piece in transit that arrives
    const tp = mock.pieces.find((q) => q.state === "in_transit");
    const file = await makeUpload(page, "transit_full.xlsx", [
      { "Бренд": "Zz Newhouse", "Артикул": "ZZ-NH-0001", "Статус": "В пути", "Поставка": "ZZ-SHIP-0001", "Дата отгрузки": "20.11.2026", "Категория": "кольцо",
        "Название модели": "Zz Orbit ring", "Коллекция": "Zz Orbit", "Цена продажи, долл": 1000 },
      { "Бренд": tp.brand, "Артикул": tp.article, "Серийный номер": tp.serial }]);
    await page.setInputFiles("#imp-file", file);
    await page.waitForFunction(() => /transit_full/.test((document.querySelector("#imp-file-name") || {}).textContent || ""));
    sent = mock.calls.filter((c) => c.action === "import").pop();
    const x0 = sent.rows[0].extra;
    check("read: status, shipment, shipping date (as a date), model name and collection go to the server", x0.status === "В пути" && x0.shipment === "ZZ-SHIP-0001" && x0.shipped_on === "2026-11-20"
      && x0.model_name === "Zz Orbit ring" && x0.collection === "Zz Orbit" && x0.category === "кольцо", JSON.stringify(x0));
    rs = await impRows(page);
    check("preview: a new design shows New design, after the row's status", rs[0].tags[0] === "New piece" && rs[0].tags.includes("New design") && rs[0].cls === "imp-create", JSON.stringify(rs[0]));
    check("preview: a new brand is a warning to check its spelling", rs[0].msgs.includes("New brand: Zz Newhouse. Check the spelling."), rs[0].msgs.join("|"));
    check("preview: the piece comes in transit, with a temporary number", rs[0].msgs.includes("Will be added to Stock, in transit.") && rs[0].msgs.includes("No serial number yet: it gets a temporary number until it arrives."), rs[0].msgs.join("|"));
    check("preview: a piece in transit in the file without a status arrives", rs[1].tags[0] === "Will update" && rs[1].msgs.includes("Arrived: the piece moves to In stock."), rs[1].msgs.join("|"));
    const line = norm(await page.textContent("#imp-summary-line"));
    check("summary: names the pieces in transit, the new designs and brands, and the arrivals", line === "In transit: 1 · New designs: 1 · New brands: 1 · Arriving: 1", line);
    // Russian
    await page.evaluate(() => setLang("ru"));
    await page.waitForSelector("#imp-rows");
    rs = await impRows(page);
    const lineRu = norm(await page.textContent("#imp-summary-line"));
    check("RU: the new design, the brand warning, the transit lines and the summary", rs[0].tags.includes("Новая модель") && rs[0].msgs.includes("Новый бренд: Zz Newhouse. Проверьте написание.")
      && rs[0].msgs.includes("Будет добавлено на Склад, в пути.") && rs[1].msgs.includes("Поступило: изделие переходит в «В наличии».")
      && lineRu === "В пути: 1 · Новые модели: 1 · Новые бренды: 1 · Поступают: 1", rs[0].msgs.join("|") + " / " + lineRu);
    await page.evaluate(() => setLang("en"));
    // load
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-done");
    const made = mock.pieces.find((q) => q.article === "ZZ-NH-0001");
    check("load: the piece is in transit with a temporary serial, and the piece in transit arrived", made && made.state === "in_transit" && made.serial_pending && /^T-\d{6}$/.test(made.serial) && tp.state === "in_stock",
      JSON.stringify(made && { s: made.state, n: made.serial }));
    check("load: the message says what happened, with the summary", /^Loaded: 1 added, 1 updated, 0 waiting for their pieces\./.test(norm(await page.textContent("#imp-done"))) && /In transit: 1/.test(await page.textContent("#imp-done")), await page.textContent("#imp-done"));

    // statuses the file cannot use
    await page.setInputFiles("#imp-file", await makeUpload(page, "statuses.xlsx", [
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-AT-0100", "Серийный номер": "ZZ.ST.0002", "Статус": "Lost" },
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-ZZ-9999", "Статус": "В пути", "Поставка": "ZZ-SHIP-0002" },
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-ZZ-9998", "Статус": "В пути", "Поставка": "ZZ-SHIP-0002", "Категория": "brooch" },
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-ZZ-9997", "Серийный номер": "ZZ.ST.0003" }]));
    await page.waitForSelector("#imp-blocked");
    rs = await impRows(page);
    check("errors: a status the page does not know", rs[0].msgs.join() === "Status: write «В наличии», «В пути», «Под заказ», «Снят с заказа» or leave it empty.", rs[0].msgs.join("|"));
    check("errors: a new design without a category", rs[1].msgs.join() === "The Catalogue does not have this design yet. Fill in the category (Категория) to create it.", rs[1].msgs.join("|"));
    check("errors: a category the Catalogue does not know", rs[2].msgs.join() === "The category is not one the Catalogue knows (ring, necklace, earrings, bracelet, cufflinks, watch, strap, clasp).", rs[2].msgs.join("|"));
    check("waiting: a row with a serial and no category says how to create the design", rs[3].tags[0] === "Waiting for the piece"
      && rs[3].msgs.join() === "The Catalogue does not have this design yet. Fill in the category to create it; without one the row is kept and applied when the piece arrives from Colibri.", rs[3].msgs.join("|"));
    // every new code has its words, in both languages
    const CODES = ["bad_status", "order_has_serial", "no_shipment", "design_needs_category", "bad_category", "design_exists", "design_id_taken", "no_design", "design_unclear", "colour_unclear", "temp_serial"];
    const words = await page.evaluate((codes) => { const out = {}; for (const l of ["en", "ru"]) { setLang(l); out[l] = codes.map((c) => IMPORT_ERR[c] ? IMPORT_ERR[c]({}) : null); } setLang("en");
      out.wait = ["no_design", "design_unclear", "colour_unclear", "bad_category", "design_exists", "design_id_taken"].map((c) => IMPORT_PENDING[c] || null); return out; }, CODES);
    check("codes: every new error code has an English text", words.en.every((t, i) => t && t !== CODES[i] && /[a-z]/i.test(t)), JSON.stringify(words.en));
    check("codes: and a Russian one", words.ru.every((t, i) => t && /[а-яё]/i.test(t) && t !== words.en[i]), JSON.stringify(words.ru));
    check("codes: the agreed English for the reference and status codes", words.en[1] === "A to-order row is a design, not a piece: leave the serial number empty."
      && words.en[5] === "This reference already exists under another spelling of the brand or reference. Check the row." && words.en[6] === "This reference is already used by another design. Check the row.", JSON.stringify(words.en));
    check("codes: a temporary number in the serial column says so", words.en[10] === "This is a temporary number, not a serial number. Leave the serial empty or enter the real one."
      && words.ru[10] === "Это временный номер, а не серийный. Оставьте серийный номер пустым или впишите настоящий.", JSON.stringify([words.en[10], words.ru[10]]));
    check("codes: every waiting reason has its words", words.wait.every(Boolean), JSON.stringify(words.wait));
    const ruWait = await page.evaluate(() => Object.values(IMPORT_PENDING).every((t) => Object.prototype.hasOwnProperty.call(RU, t)));
    check("codes: every waiting reason has a Russian pair", ruWait);
    check("import statuses: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- the upload: To order / Off order rows (catalogue to order, task 5)
  await run("import: to order, off order", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    const known = mock.pieces[0];
    const file = await makeUpload(page, "to_order.xlsx", [
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Код цвета": "ZZ1", "Цена продажи, долл": 1000, "Размер": "52, 54" },
      { "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-0001", "Статус": "Под заказ", "Категория": "кольцо" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Снят с заказа", "Код цвета": "ZZ2" }]);
    await page.setInputFiles("#imp-file", file);
    await page.waitForSelector("#imp-rows");
    const sent = mock.calls.filter((c) => c.action === "import").pop();
    check("order: the status words are sent as typed, without a serial", sent.rows[0].extra.status === "Под заказ" && sent.rows[2].extra.status === "Снят с заказа" && !("Серийный номер" in sent.rows[0].colibri), JSON.stringify(sent.rows[0]));
    let rs = await impRows(page);
    check("order: a to-order row is tagged To order, with its price and sizes", rs[0].tags.join() === "To order" && rs[0].cls === "imp-order"
      && rs[0].msgs.includes("Order price 12 500 000 so'm.") && rs[0].msgs.includes("Sizes to order: 52, 54"), JSON.stringify(rs[0]));
    check("order: a new design is tagged New design, and a price left empty is Price on request", rs[1].tags.join() === "To order,New design" && rs[1].msgs.includes("Price on request")
      && rs[1].msgs.includes("New brand: Zz Orderhouse. Check the spelling.") && !rs[1].msgs.some((m) => /^Sizes to order/.test(m)), JSON.stringify(rs[1]));
    check("order: an off-order row is tagged Off order", rs[2].tags.join() === "Off order" && rs[2].cls === "imp-order_off", JSON.stringify(rs[2]));
    let line = norm(await page.textContent("#imp-summary-line"));
    check("order: the summary line shows To order and Off order", /(^| · )To order: 2 · Off order: 1( · |$)/.test(line), line);
    check("order: the file can be loaded", !!(await page.$("#imp-apply")) && !(await page.$("#imp-blocked")));
    await page.evaluate(() => setLang("ru"));
    await page.waitForSelector("#imp-rows");
    rs = await impRows(page);
    line = norm(await page.textContent("#imp-summary-line"));
    check("order RU: tags, price lines and summary", rs[0].tags.join() === "Под заказ" && rs[0].msgs.includes("Размеры под заказ: 52, 54") && rs[1].msgs.includes("Цена по запросу")
      && rs[2].tags.join() === "Снят с заказа" && /Под заказ: 2 · Снято с заказа: 1/.test(line), JSON.stringify(rs) + line);
    await page.evaluate(() => setLang("en"));
    // F7: a new design made by a to-order row is not marked new, and the preview says so
    await page.waitForSelector("#imp-rows"); rs = await impRows(page);
    check("F7: a new design to order says it is not marked new", rs[1].msgs.includes("The design will be created in the Catalogue, not marked new.") && !rs[1].msgs.some((m) => /marked new\.$/.test(m) && !/not marked/.test(m)), JSON.stringify(rs[1]));
    check("F7: the guide says designs created by to-order rows are not marked new", /Designs created by to-order rows are not marked new\./.test(await page.textContent("#imp-guide-rules")), await page.textContent("#imp-guide-rules"));
    // F7: a load of to-order rows only says what it did, not "0 updated, 0 waiting"
    await page.click("#imp-apply"); await yes(page); await page.waitForSelector("#imp-done");
    check("F7: an order-only load says Loaded and the to-order part only", norm(await page.textContent("#imp-done")) === "Loaded. New designs: 1 · New brands: 1 · To order: 2 · Off order: 1.", await page.textContent("#imp-done"));
    // F7: the same file again: the colours already marked are No change (as on the server)
    await page.setInputFiles("#imp-file", file); await page.waitForSelector("#imp-rows");
    rs = await impRows(page);
    check("F7: a to-order row already marked the same is No change", rs[0].tags.join() === "No change" && rs[1].tags.join() === "No change", JSON.stringify(rs.slice(0, 2)));
    // F7: a new design to order without a category is refused, as on the server
    await page.setInputFiles("#imp-file", await makeUpload(page, "to_order_nocat.xlsx", [{ "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-0002", "Статус": "Под заказ" }]));
    await page.waitForSelector("#imp-blocked");
    rs = await impRows(page);
    check("F7: a new design to order without a category is an error", rs[0].msgs.join() === "The Catalogue does not have this design yet. Fill in the category (Категория) to create it.", JSON.stringify(rs[0]));
    const f7 = await page.evaluate(() => { const ks = ["The design will be created in the Catalogue, not marked new.", "Loaded.",
      "A design the Catalogue does not have is created from the row and marked new. It needs the category ({c}); the model name ({m}) and collection ({k}) are taken when given. Designs created by to-order rows are not marked new."];
      return ks.filter((k) => !Object.prototype.hasOwnProperty.call(RU, k) || !/[а-яё]/i.test(RU[k])); });
    check("F7: the new words have their Russian pairs", f7.length === 0, f7.join("|"));
    await page.evaluate(() => setLang("ru"));
    check("F7 RU: the guide line in Russian", /Модели, созданные строками «Под заказ», не отмечаются как новые/.test(await page.textContent("#imp-guide-rules")), await page.textContent("#imp-guide-rules"));
    await page.evaluate(() => setLang("en"));

    // the errors
    await page.setInputFiles("#imp-file", await makeUpload(page, "to_order_bad.xlsx", [
      { "Бренд": known.brand, "Артикул": known.article, "Серийный номер": "ZZ.OR.0001", "Статус": "Под заказ" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Поставка": "ZZ-SHIP-0003", "Код цвета": "ZZ3" },
      { "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-9999", "Статус": "Снят с заказа" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Код цвета": "ZZ4" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Код цвета": "ZZ4" }]));
    await page.waitForSelector("#imp-blocked");
    rs = await impRows(page);
    check("order errors: a serial on a to-order row", rs[0].msgs.join() === "A to-order row is a design, not a piece: leave the serial number empty.", rs[0].msgs.join("|"));
    check("order errors: a shipment on a to-order row", rs[1].msgs.join() === "A to-order row has no shipment.", rs[1].msgs.join("|"));
    check("order errors: off order for a design the Catalogue does not have", rs[2].msgs.join() === "This design is not in the Catalogue, so there is nothing to take off order.", rs[2].msgs.join("|"));
    check("order errors: one colour named twice", rs[3].msgs.join() === "This colour is named by more than one to-order row in the file." && rs[4].msgs.join() === rs[3].msgs.join(), rs[3].msgs.join("|"));
    const words = await page.evaluate(() => { const out = {}; for (const l of ["en", "ru"]) { setLang(l); out[l] = ["order_has_serial", "order_has_shipment", "order_not_found", "order_repeated"].map((c) => IMPORT_ERR[c] ? IMPORT_ERR[c]({}) : null); } setLang("en"); return out; });
    check("order errors: Russian pairs", words.ru.every((t, i) => t && /[а-яё]/i.test(t) && t !== words.en[i]) && words.ru[1] === "В строке «Под заказ» не бывает поставки.", JSON.stringify(words.ru));
    check("order errors: status_later is gone", await page.evaluate(() => !("status_later" in IMPORT_ERR)));

    // the guide
    const guide = await page.evaluate(() => ({ steps: document.querySelector("#imp-guide-steps").textContent, rules: document.querySelector("#imp-guide-rules").textContent, cols: document.querySelector("#imp-guide-cols").textContent }));
    check("guide: the status rule names the four values", ["«В наличии»", "«В пути»", "«Под заказ»", "«Снят с заказа»"].every((w) => guide.rules.includes(w)), guide.rules);
    check("guide: a to-order row is a design, not a piece", /to-order row \(«Под заказ»\) is a design, not a piece/.test(guide.rules) && /Price on request/.test(guide.rules) && /sizes that can be ordered/.test(guide.rules), guide.rules);
    check("guide: the serial may be empty for a piece in transit and for a to-order row", /Only a piece in transit and a to-order row may leave it empty\./.test(guide.steps), guide.steps);
    check("guide: nothing says To order is unavailable", !/not available yet/.test(guide.steps + guide.rules + guide.cols), guide.rules);
    check("guide: the status column describes all four", ["«Под заказ»", "«Снят с заказа»"].every((w) => guide.cols.includes(w)), guide.cols);
    await page.evaluate(() => setLang("ru"));
    const ru = await page.evaluate(() => document.querySelector("#imp-guide-rules").textContent + document.querySelector("#imp-guide-steps").textContent);
    check("guide RU: no English left in the order wording", /Снят с заказа/.test(ru) && /Цена по запросу/.test(ru) && !/to-order|not a piece/.test(ru), ru);
    await page.evaluate(() => setLang("en"));
    // at most 500 to-order rows a file (F2): the guide says so, and the server's refusal is shown
    check("guide: a file carries at most 500 to-order rows", /at most 500 to-order rows/.test(guide.rules), guide.rules);
    await page.evaluate(() => setLang("ru"));
    check("guide RU: the 500-row limit in Russian", /не больше 500 строк/.test(await page.textContent("#imp-guide-rules")), await page.textContent("#imp-guide-rules"));
    await page.evaluate(() => setLang("en"));
    await page.setInputFiles("#imp-file", await makeUpload(page, "to_order_many.xlsx", Array.from({ length: 501 }, (_, i) => (
      { "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-" + String(i + 1).padStart(4, "0"), "Статус": "Под заказ", "Категория": "кольцо" }))));
    await page.waitForSelector("#imp-err");
    check("order: more than 500 to-order rows is refused with the server's words", (await page.textContent("#imp-err .err-t")) === "The file has more than 500 to-order rows. Split it.", await page.textContent("#imp-err"));
    const miss = await page.evaluate(() => ["To order", "Off order", "Price on request", "Sizes to order: {s}", "To order: {n}", "Off order: {n}"].filter((k) => !Object.prototype.hasOwnProperty.call(RU, k)));
    check("order: every new word has its Russian pair", miss.length === 0, miss.join("|"));
    check("order: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("confirms: an import's Load", async () => {
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { dsf: SHOTS ? 2 : 0 });
    await settled(page);
    const applies = () => mock.calls.filter((c) => c.action === "import" && c.apply === true);
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    const i = await cfInfo(page);
    check("load: Load asks first, with the number of rows, the file and only the counts above 0",
      i.title === "Load 3 rows?" && rowsAre(i, [["Will update", "", "2"], ["Waiting for their piece", "", "1"]]) && /File: upload_ok\.xlsx/.test(i.text) && i.ok === "Load" && i.primary && !i.danger && i.focus, JSON.stringify(i));
    await no(page);
    check("load: Cancel loads nothing and leaves the preview as it was", applies().length === 0 && !!(await page.$("#imp-rows")) && (await page.textContent("#imp-apply")).trim() === "Load 3 rows" && !(await page.$("#imp-done")));
    // two presses: one question; a press while it is open adds nothing
    await page.evaluate(() => { importApply(); importApply(); });
    await page.waitForSelector(CF);
    check("load: one question at a time", (await cfInfo(page)).n === 1);
    await yes(page);
    await page.waitForSelector("#imp-done");
    check("load: once confirmed the rows are sent with apply, once", applies().length === 1 && applies()[0].rows.length === 3);
    // the browser's Back to the list while the question is open: a yes afterwards loads nothing
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    await page.waitForSelector(CF);
    await page.goBack();
    await page.waitForFunction(() => location.hash !== "#/import" && !document.querySelector("#screen-import"));
    if (await page.$(CF)) await yes(page);
    await page.waitForTimeout(200);
    check("load: a yes after the browser's Back left Import loads nothing", applies().length === 1 && !(await page.$(CF)), applies().length);
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    // the button and the question count the same rows (one helper)
    const cnt = await page.evaluate(() => [importToLoad({ update: 2, pending: 1 }), importToLoad({ update: 1, pending: 0, create: 2, to_order: 3, off_order: 4 })].join());
    check("load: importToLoad counts update, pending, new, to order and off order", cnt === "3,10", cnt);
    // the rows from a full summary: order, labels, zeros left out
    const all = await page.evaluate(() => importConfirmRows({ create: 2, arrived: 1, repriced: 3, new_designs: 1, new_colours: 2, new_brands: 1, to_order: 4, off_order: 0, pending: 0, update: 5, same: 7, error: 0 }).map((r) => r.label + "=" + r.becomes).join("|"));
    check("load: Will update first, then the other counts in order, those at 0, No change, arrivals and price changes left out", all === "Will update=5|New pieces=2|New designs=1|New colours=2|New brands=1|Marked to order=4", all);
    const ofs = await page.evaluate(() => { const s = { update: 5, arrived: 1, repriced: 3 }; const en = [importOfWhich(s), importOfWhich({ update: 2, arrived: 2, repriced: 0 }), importOfWhich({ update: 4, arrived: 0, repriced: 1 }), String(importOfWhich({ update: 3 }))];
      LANG = "ru"; const ru = [importOfWhich(s), importOfWhich({ update: 21, arrived: 21, repriced: 0 })]; LANG = "en"; return en.concat(ru).join("|"); });
    check("load: arrivals and price changes (part of Will update) are one \"of which\" line, in both languages", ofs === "Of which: 1 arrives, 3 change price.|Of which: 2 arrive.|Of which: 1 changes price.|null|Из них: 1 поступает, 3 меняют цену.|Из них: 21 поступает.", ofs);
    const ruAll = await page.evaluate(() => { LANG = "ru"; const r = importConfirmRows({ create: 1, arrived: 1, repriced: 1, new_designs: 1, new_colours: 1, new_brands: 1, to_order: 1, off_order: 1, pending: 1, update: 2 }).map((x) => x.label).join("|"); LANG = "en"; return r; });
    check("load RU: every label in Russian, Will update in the summary card's words", !/[A-Za-z]/.test(ruAll) && ruAll.split("|").length === 8 && ruAll.startsWith("Будет обновлено|"), ruAll);
    // on screen: Will update, the of-which line right under it, then the other rows
    await page.evaluate(() => { const s = { update: 5, arrived: 1, repriced: 3, create: 2, pending: 0, to_order: 0, off_order: 0 }; const p = importConfirmParts(s, "zz.xlsx");
      kitConfirm({ title: "ZZ", body: p.body, changes: p.changes, ok: "Load", lang: "en" }); });
    const om = await cfInfo(page);
    const order = await page.evaluate(() => [...document.querySelectorAll(".kit-confirm .kit-change-lbl, .kit-confirm .imp-of-which")].map((n) => n.textContent.trim()).join("|"));
    check("load: the of-which line sits right under Will update, quiet, before the other rows", rowsAre(om, [["Will update", "", "5"], ["New pieces", "", "2"]])
      && order === "Will update|Of which: 1 arrives, 3 change price.|New pieces" && /File: zz\.xlsx/.test(om.text) && await page.$eval(".kit-confirm .imp-of-which", (n) => n.classList.contains("kit-calm")), order);
    await no(page);
    const plur = await page.evaluate(() => { LANG = "ru"; const r = [1, 2, 5, 11, 21, 22, 25, 101].map((n) => tr("Load {r}?", { r: pl(n, "row") })).join("|"); LANG = "en"; return r + "|" + [1, 2].map((n) => tr("Load {r}?", { r: pl(n, "row") })).join("|"); });
    check("load: the title counts rows in both languages (Russian one, few, many)", plur === "Загрузить 1 строку?|Загрузить 2 строки?|Загрузить 5 строк?|Загрузить 11 строк?|Загрузить 21 строку?|Загрузить 22 строки?|Загрузить 25 строк?|Загрузить 101 строку?|Load 1 row?|Load 2 rows?", plur);
    // Russian, end to end (the same file again: the waiting row only)
    await page.evaluate(() => setLang("ru"));
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    const ru = await cfInfo(page);
    check("load: a preview with no summary line prints no \"null\" in its place", !(await page.evaluate(() => [...document.querySelector("#screen-import").childNodes].some((n) => n.nodeType === 3 && /null/.test(n.textContent)))));
    check("load RU: the question in Russian", ru.title === "Загрузить 1 строку?" && rowsAre(ru, [["Ждут своего изделия", "", "1"]]) && ru.ok === "Загрузить" && ru.cancel === "Отмена" && /Файл: upload_ok\.xlsx/.test(ru.text), JSON.stringify(ru));
    await no(page);
    check("load RU: Cancel loads nothing", applies().length === 1);
    await page.evaluate(() => setLang("en"));
    check("load: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // the 1280 px screenshot of the Load question, in Russian, on a fresh file
  if (SHOTS) await run("confirms: screenshot 1280", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { dsf: 2 });
    await settled(page);
    await page.evaluate(() => setLang("ru"));
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    await page.setInputFiles("#imp-file", path.join(__dirname, "fixtures", "upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    await cfInfo(page); await page.waitForTimeout(400);
    await shot(page, "import-confirm-1280-ru");
    await ctx.close();
  });
};
