// The printed sheet and the PDF, with its panel.
//   node qa/test.js sheet
const { ok, open, unlock, count, settle, setLangUI, PAGE, API, total, MODELS } = require("../page");

module.exports = async (browser) => {
  // the sheet waits for its pictures: the print window takes the page as it is at that instant
  {
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    const { ctx, page, errors } = await open(browser);
    const withPhoto = MODELS.filter((m) => m.in_stock && m.image_key).slice(0, 2), bare = MODELS.find((m) => m.in_stock && !m.image_key);
    let n = 0;
    await page.route("**/catalogue-photos/**", async (route) => {
      if (route.request().url().includes(encodeURIComponent(withPhoto[1].model_id) + "/")) return route.fulfill({ status: 404, body: "" });   // one photo is missing
      n++; await new Promise((r) => setTimeout(r, 700));                                                                                       // the other is slow
      return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    });
    await unlock(page);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), [withPhoto[0], withPhoto[1], bare].map((m) => ({ m: m.model_id, v: null })));
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    await page.evaluate(() => { window.print = () => { window.__at = [...document.querySelectorAll("#print img")].map((i) => ({ cls: i.className, done: i.complete, w: i.naturalWidth })); }; });
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet");
    await page.click("#sheet-print");
    ok((await page.textContent("#sheet-print")).includes("Preparing") && await page.evaluate(() => window.__at === undefined), "the sheet does not print before its pictures are in");
    ok(await page.$$eval(".sel-sheet input", (xs) => xs.length === 2 && xs.every((x) => x.disabled)), "while the sheet is prepared its options cannot be changed");
    await page.waitForFunction(() => window.__at);
    const at = await page.evaluate(() => window.__at);
    ok(at.length === 2 && at.every((i) => i.done && i.w > 0), "at the moment of printing every picture on the sheet is loaded: the mark and the one photo there is", at);
    // brand logos on the sheet are sized by shape, not all to one height
    const boxes = await page.evaluate(() => ({ wide: logoBox(700 / 68), mid: logoBox(700 / 235), square: logoBox(271 / 240), bad: logoBox(NaN) }));
    ok(boxes.wide.h === 9 && boxes.wide.w < 96 && Math.abs(boxes.mid.h - 16) < 0.2 && Math.abs(boxes.mid.w - 47.8) < 0.3 && boxes.square.h === 20 && boxes.square.w < 24 && boxes.bad.h === 16,
      "a long one-line logo is printed lower and a stacked one taller, about the same area each", boxes);
    const sized = await page.evaluate(async () => {
      const host = document.querySelector("#print"), row = document.createElement("div");
      row.className = "ps-logos";
      for (const b of ["Bulgari", "Dinh Van", "Cyrus"]) { const i = document.createElement("img"); i.src = brandLogo(b); row.append(i); }
      host.append(row);
      await sheetPictures();
      const out = [...row.querySelectorAll("img")].map((i) => ({ h: parseFloat(i.style.height), w: parseFloat(i.style.width), r: i.naturalWidth / i.naturalHeight }));
      row.remove();
      return out;
    });
    ok(sized.length === 3 && sized.every((i) => i.r > 0 && Math.abs(i.w / i.h - i.r) < 0.15 && i.w <= 96 && i.h >= 9 && i.h <= 20) && sized[0].h < sized[1].h && sized[1].h < sized[2].h,
      "each brand logo on the sheet gets its own size once it has loaded: Bulgari lowest, Cyrus tallest", sized);
    ok(!/null|undefined/.test(await page.evaluate(() => document.querySelector("#print").textContent)), "the sheet has no stray null or undefined in its text");
    const boxes2 = await page.$$eval("#print .ps-ph", (ns) => ns.map((n) => n.querySelector("img") ? "photo" : n.textContent));
    ok(boxes2.join() === "photo,Photo coming soon,Photo coming soon" && await count(page, "#print .mono") === 0, "a piece with no photo, and one whose photo will not load, say so, without a monogram", boxes2);
    // on paper: the house colours only (navy, slate, mist, card, white), square, no shadow
    await page.emulateMedia({ media: "print" });
    const paper = await page.evaluate(async () => {
      S.cart.forEach((x) => { S.cartDisc[discKey(x)] = 10; }); buildPrintSheet(S.cart.concat({ m: "ZZ0001", v: null }).map(selLine), { who: "", prices: true }); await sheetPictures();
      const house = ["rgb(0, 26, 74)", "rgb(8, 41, 102)", "rgb(91, 100, 120)", "rgb(211, 220, 233)", "rgb(238, 241, 247)", "rgb(255, 255, 255)"], odd = [];
      for (const n of document.querySelectorAll("#print, #print *")) {
        const c = getComputedStyle(n), used = [c.color];
        if (c.backgroundColor !== "rgba(0, 0, 0, 0)") used.push(c.backgroundColor);
        for (const k of ["Top", "Right", "Bottom", "Left"]) if (parseFloat(c["border" + k + "Width"])) used.push(c["border" + k + "Color"]);
        for (const u of used) if (!house.includes(u)) odd.push(n.className + " " + u);
        if (c.borderRadius !== "0px" || c.boxShadow !== "none") odd.push(n.className + " shape");
      }
      return { odd, was: document.querySelectorAll("#print .ps-was").length, total: document.querySelectorAll("#print .ps-net").length };
    });
    ok(!paper.odd.length && paper.was > 0 && paper.total === 1, "the printed sheet is in the house colours, square", paper);
    await page.emulateMedia({ media: "screen" });
    ok(n > 0 && errors.length === 0, "the slow photo was waited for, without script errors", { n, errors });
    ok(await page.$$eval(".sel-sheet input", (xs) => xs.every((x) => !x.disabled)), "once it has gone to print the options open again");
    await ctx.close();
  }
  // ------------------------------------------------ the selection as a PDF file
  // The sheet leaves as a real PDF: shared where the device can share a file, saved to the downloads elsewhere.
  {
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    const PHOTOS = "https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/";
    const stock = MODELS.filter((m) => m.in_stock);
    const withPhoto = stock.find((m) => m.image_key), bare = stock.find((m) => !m.image_key && m.model_id !== withPhoto.model_id);
    const two = (n) => String(n).padStart(2, "0"), now = new Date();
    const day = two(now.getDate()) + "." + two(now.getMonth() + 1) + "." + now.getFullYear();
    // what a test reads of the file on hand: its bytes (as text, a character a byte) and what the panel keeps beside it
    const pdfNow = (page) => page.evaluate(async () => {
      const o = S.selSheet, b = new Uint8Array(await o.file.arrayBuffer());
      let s = "";
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      return { bytes: s, name: o.file.name, type: o.file.type, isFile: o.file instanceof File, text: o.pdfText, pages: o.pdfPages, photos: o.pdfPhotos };
    });
    const ready = (page, label) => page.waitForFunction((l) => { const b = document.querySelector("#sheet-go"); return b && !b.disabled && b.textContent === l && S.selSheet && S.selSheet.file; }, label, { timeout: 20000 });
    const wellMade = (f) => {
      const at = Number((f.bytes.match(/startxref\n(\d+)\n%%EOF\n$/) || [])[1]);
      const table = f.bytes.slice(at).match(/^xref\n0 (\d+)\n((?:\d{10} \d{5} [fn] \n)+)trailer\n<< \/Size (\d+) \/Root 1 0 R \/Info 3 0 R >>\n/);
      const rows = table ? table[2].match(/.{18}\n/g) : [];
      // every row of the table points at the object it names
      const points = rows.slice(1).every((r, i) => f.bytes.startsWith((i + 1) + " 0 obj\n", Number(r.slice(0, 10))));
      return { head: f.bytes.startsWith("%PDF-1.4\n"), end: f.bytes.endsWith("%%EOF\n"), xref: f.bytes.startsWith("xref\n", at), table: !!table && Number(table[1]) === rows.length && table[1] === table[3], points,
        pages: (f.bytes.match(/\/Type \/Page(?!s)/g) || []).length, images: (f.bytes.match(/\/Filter \/DCTDecode/g) || []).length, count: Number((f.bytes.match(/\/Type \/Pages \/Count (\d+)/) || [])[1]),
        a4: f.bytes.includes("/MediaBox [0 0 595 842]"), info: f.bytes.includes("/Title (Delardi selection)") && f.bytes.includes("/Producer (Delardi Catalogue)"), jpeg: f.bytes.includes("stream\n\xFF\xD8\xFF") };
    };
    const good = (w, n) => w.head && w.end && w.xref && w.table && w.points && w.a4 && w.info && w.jpeg && w.pages === n && w.images === n && w.count === n;
    const openSel = async (page, models) => {
      await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), models.map((m) => ({ m: m.model_id, v: null })));
      await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    };
    const openPanel = async (page) => { await page.click(".sel-actions .btn.primary"); await page.waitForSelector(".sel-sheet"); };

    // ---- a device that cannot share a file (a desk computer): the PDF is saved
    {
      const { ctx, page, errors } = await open(browser, { init: () => { delete Navigator.prototype.share; delete Navigator.prototype.canShare; } });
      const asked = [];
      page.on("request", (r) => asked.push(r.url()));
      let slow = 0;
      await page.route("**/catalogue-photos/**", async (route) => {
        if (route.request().resourceType() === "fetch") slow++;            // the PDF's own asking; the selection page shows the same photo as a picture
        await new Promise((r) => setTimeout(r, 600));                      // the photo takes its time: the button has to wait for it
        return route.fulfill({ status: 200, contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" }, body: PNG });
      });
      await unlock(page);
      await openSel(page, [withPhoto]);
      await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
      asked.length = 0;
      await openPanel(page);
      ok(await page.isDisabled("#sheet-go") && (await page.textContent("#sheet-go")) === "Preparing…" && await page.evaluate(() => S.selSheet.file === null), "pdf: while the file is made the main button waits, disabled");
      ok((await page.textContent("#sheet-hint")) === "The PDF is saved to your downloads.", "pdf: without sharing the panel says the PDF goes to the downloads", await page.textContent("#sheet-hint"));
      await ready(page, "Save PDF");
      // it cannot be made: the panel says so itself, nothing lies over its buttons; then it can
      await page.evaluate(() => { window.__sheet = pdfSheet; pdfSheet = () => Promise.reject(new Error("zz")); sheetPrepare(S.selSheet); });
      await page.waitForFunction(() => { const b = document.querySelector("#sheet-go"); return !b.disabled && b.textContent === "Try again"; });
      ok((await page.textContent("#sheet-hint")) === "Could not prepare the PDF." && !(await page.$("#toast.show.err")), "pdf: a PDF that cannot be made is said in the panel, not over it");
      await page.evaluate(() => { pdfSheet = window.__sheet; });
      await page.click("#sheet-go"); await ready(page, "Save PDF");
      ok((await page.textContent("#sheet-hint")) === "The PDF is saved to your downloads.", "pdf: made on the second try, the panel no longer says it failed");
      const f1 = await pdfNow(page), w1 = wellMade(f1);
      ok(good(w1, 1), "pdf: one piece makes a well-formed one-page PDF 1.4 (header, %%EOF, startxref at the xref table, every object where the table says, one JPEG a page, A4)", w1);
      ok(f1.isFile && f1.type === "application/pdf" && f1.name === "Delardi_Selection_" + day + ".pdf", "pdf: with no name typed the file is Delardi_Selection_<day>.pdf", f1.name);
      ok(f1.photos === 1 && slow > 0, "pdf: the piece's photo is fetched and drawn", { photos: f1.photos, slow });
      ok(f1.text.includes(withPhoto.brand.toUpperCase()) && f1.text.includes("Ref. " + withPhoto.article) && f1.text.some((t) => t.includes("so'm")) && f1.text.includes("Prepared for: Delardi client")
        && f1.text.includes("Prepared by Tester") && f1.text.includes("A selection for you") && f1.text.includes("Bukhara 26, Tashkent") && f1.text.includes("Prices are indicative only and are confirmed at the boutique."),
        "pdf: it says what the printed sheet says: the boutique, the title, who it is for, the piece, its price, who prepared it", f1.text);
      ok(!f1.text.some((t) => /null|undefined/.test(t)) && !f1.text.some((t) => t.includes("Total")), "pdf: no stray null or undefined, and no total for a single piece", f1.text);
      // the tap saves it
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#sheet-go")]);
      ok(dl.suggestedFilename() === f1.name && dl.url().startsWith("blob:"), "pdf: Save PDF puts the file in the downloads under its name", dl.suggestedFilename());
      const saved = require("fs").readFileSync(await dl.path());
      ok(saved.length === f1.bytes.length && saved.subarray(0, 8).toString("latin1") === "%PDF-1.4", "pdf: the saved file is the one that was prepared", saved.length);
      // a name typed: the file on hand is out of date at once, a new one follows
      await page.evaluate(() => { window.__f1 = S.selSheet.file; });
      const heldBack = await page.evaluate(() => { const i = document.querySelector("#sheet-who"); i.value = "Zz Test Client One"; i.dispatchEvent(new Event("input", { bubbles: true })); const b = document.querySelector("#sheet-go"); return b.disabled && b.textContent === "Preparing…" && S.selSheet.file === null; });
      ok(heldBack, "pdf: typing a name disables the button until the new file is ready");
      await ready(page, "Save PDF");
      const f2 = await pdfNow(page);
      ok(await page.evaluate(() => S.selSheet.file !== window.__f1) && f2.name === "Delardi_Selection_Zz_Test_Client_One_" + day + ".pdf" && f2.text.includes("Prepared for: Zz Test Client One") && f2.bytes !== f1.bytes,
        "pdf: the new file carries the name, in the sheet and in its own name", f2.name);
      ok(slow === 1, "pdf: the photo is not fetched again for the second file", slow);
      // prices off
      const heldBack2 = await page.evaluate(() => { document.querySelector("#sheet-prices").click(); const b = document.querySelector("#sheet-go"); return b.disabled && S.selSheet.file === null; });
      await ready(page, "Save PDF");
      const f3 = await pdfNow(page);
      ok(heldBack2 && !f3.text.some((t) => /so'm|indicative/.test(t)) && f3.bytes !== f2.bytes && good(wellMade(f3), 1), "pdf: Show prices off makes a new file without a price in it", f3.text);
      // two quick changes: only the last one counts
      await page.evaluate(() => { document.querySelector("#sheet-prices").click(); const i = document.querySelector("#sheet-who"); i.value = "Зз Тест Клиент"; i.dispatchEvent(new Event("input", { bubbles: true })); });
      await ready(page, "Save PDF");
      const f4 = await pdfNow(page);
      ok(f4.name === "Delardi_Selection_Зз_Тест_Клиент_" + day + ".pdf" && f4.text.includes("Prepared for: Зз Тест Клиент") && f4.text.some((t) => t.includes("so'm")), "pdf: after two quick changes the file is of the last state; a Cyrillic name is kept", f4.name);
      const names = await page.evaluate(() => [sheetFileName("  Zz  Test/Client: №1?  "), sheetFileName("Zz-Test_" + "x".repeat(60)), sheetFileName("  "), sheetFileName("../..\\")]);
      ok(names[0] === "Delardi_Selection_Zz_TestClient_1_" + day + ".pdf" && names[1] === "Delardi_Selection_Zz-Test_" + "x".repeat(32) + "_" + day + ".pdf" && names[2] === "Delardi_Selection_" + day + ".pdf" && names[3] === names[2],
        "pdf: the name in the file's name is made safe: letters, digits, - and _ only, spaces as _, 40 characters at most", names);
      // printing stays on a desk computer
      ok(await count(page, "#sheet-print") === 1 && (await page.textContent("#sheet-print")) === "Print", "pdf: a desk computer keeps a Print button");
      await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 1);
      ok(await page.evaluate(() => document.querySelector("#print").textContent.includes("Зз Тест Клиент")), "pdf: Print still builds the sheet and opens the print window");
      // nothing was asked of anyone but the page, its API and the catalogue's photo storage
      const odd = asked.filter((u) => !u.startsWith(PAGE) && u !== API && !u.startsWith(PHOTOS) && !u.startsWith("data:") && !u.startsWith("blob:"));
      ok(odd.length === 0 && asked.some((u) => u.startsWith(PHOTOS)), "pdf: making the file asks nothing of any other address", odd);
      // closing while a file is being made: it is dropped, nothing comes back to a closed panel
      const left = await page.evaluate(async () => {
        const o = S.selSheet; document.querySelector("#sheet-prices").click(); const job = o.job;
        closeSheetOptions();
        await new Promise((r) => setTimeout(r, 700));
        return { stopped: job.signal.aborted, file: o.file, urls: o.urls.length, pics: o.pics.size, panel: !!document.querySelector(".sel-sheet"), state: S.selSheet };
      });
      ok(left.stopped && left.file === null && left.urls === 0 && left.pics === 0 && !left.panel && left.state === null, "pdf: closing the panel stops the making and gives back what it held", left);
      // a canvas that refuses to be read (a foreign picture got onto it): the page is drawn again without photos, and the file is still made
      await page.evaluate(() => { const real = HTMLCanvasElement.prototype.toBlob; window.__refused = 0; HTMLCanvasElement.prototype.toBlob = function (...a) { if (!window.__refused) { window.__refused++; throw new DOMException("tainted", "SecurityError"); } return real.apply(this, a); }; });
      await openPanel(page); await ready(page, "Save PDF");
      ok(await page.evaluate(() => window.__refused) === 1 && good(wellMade(await pdfNow(page)), 1), "pdf: a page that cannot be read off its canvas is drawn again plainly rather than leaving no file");
      await page.click(".sel-sheet header .btn");
      // a full selection runs over several pages
      await openSel(page, stock.slice(0, 24));
      await openPanel(page); await ready(page, "Save PDF");
      const big = await pdfNow(page), wb = wellMade(big);
      ok(await count(page, ".sel-row") === 24 && big.pages > 1 && good(wb, big.pages), "pdf: 24 pieces run over several pages, each page one JPEG", wb);
      ok(big.text.includes("24") && big.text.includes("1 / " + big.pages) && big.text.includes(big.pages + " / " + big.pages) && big.text.some((t) => t.startsWith("Total")), "pdf: every piece is numbered, the pages too, and the total is there", big.text.slice(-12));
      await page.click(".sel-sheet header .btn");
      // Russian
      await setLangUI(page, "ru"); await settle(page);
      await openPanel(page);
      ok((await page.textContent("#sheet-hint")) === "PDF сохранится в загрузках." && (await page.textContent("#sheet-print")) === "Печать", "pdf: the hint and Print in Russian", await page.textContent("#sheet-hint"));
      await ready(page, "Сохранить PDF");
      const ru = await pdfNow(page);
      ok(ru.text.includes("Подборка для вас") && ru.text.includes("Для кого: Клиент Delardi") && ru.text.some((t) => t.includes("сум")) && !ru.text.some((t) => /so'm|UZS|Prepared|Total/.test(t)), "pdf: the Russian sheet is in Russian", ru.text.slice(0, 8));
      ok(errors.length === 0, "pdf: no script errors on the way", errors);
      await ctx.close();
    }

    // ---- a device that can share a file (the boutique's iPads): the PDF goes to the share sheet, straight from the tap
    {
      const shareStub = () => {
        window.__shares = []; window.__shareFail = null;
        Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: (d) => !!(d && d.files && d.files.length && d.files.every((f) => f.type === "application/pdf")) });
        Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: (d) => {
          window.__shares.push({ n: d.files.length, type: d.files[0].type, name: d.files[0].name, size: d.files[0].size, isFile: d.files[0] instanceof File, title: d.title, same: d.files[0] === S.selSheet.file });
          return window.__shareFail ? Promise.reject(new DOMException("no", window.__shareFail)) : Promise.resolve();
        } });
      };
      const { ctx, page, errors } = await open(browser, { viewport: { width: 820, height: 1180 }, touch: true, mobile: true, init: shareStub });
      const downloads = [];
      page.on("download", (d) => downloads.push(d.suggestedFilename()));
      await page.route("**/catalogue-photos/**", (route) => route.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));   // no photo comes: the words stand in
      await unlock(page);
      await openSel(page, [withPhoto, bare]);
      await openPanel(page);
      ok((await page.textContent("#sheet-hint")) === "The PDF can be sent straight to Telegram or saved to Files.", "share: the panel says the PDF can go straight to Telegram or Files", await page.textContent("#sheet-hint"));
      ok(await page.evaluate(() => !matchMedia("(hover: hover) and (pointer: fine)").matches) && await count(page, "#sheet-print") === 0 && await count(page, ".sel-sheet footer .btn") === 2, "share: a touch device has no Print button");
      await ready(page, "Share PDF");
      const f = await pdfNow(page);
      ok(f.photos === 0 && good(wellMade(f), 1) && f.text.filter((t) => t === "Photo coming soon").length === 2 && f.text.some((t) => t.startsWith("Total")), "share: with no photo to be had the file is still made, and says so once a piece", { photos: f.photos });
      await page.click("#sheet-go"); await settle(page);
      let shares = await page.evaluate(() => window.__shares);
      ok(shares.length === 1 && shares[0].n === 1 && shares[0].type === "application/pdf" && shares[0].isFile && shares[0].same && shares[0].size === f.bytes.length && shares[0].name === "Delardi_Selection_" + day + ".pdf" && /Delardi/.test(shares[0].title),
        "share: the tap shares once, one PDF file, the one prepared, under its name", shares);
      ok(downloads.length === 0 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show"))), "share: a share that went through saves nothing and says nothing", downloads);
      // a name in Cyrillic
      await page.fill("#sheet-who", "Зз Тестовый Клиент");
      ok(await page.isDisabled("#sheet-go"), "share: a typed name disables the button until the new file is ready");
      await page.click("#sheet-go", { force: true }).catch(() => {});
      ok((await page.evaluate(() => window.__shares.length)) === 1, "share: nothing is shared while the file is being made");
      await ready(page, "Share PDF");
      await page.click("#sheet-go"); await settle(page);
      shares = await page.evaluate(() => window.__shares);
      ok(shares.length === 2 && shares[1].name === "Delardi_Selection_Зз_Тестовый_Клиент_" + day + ".pdf" && shares[1].same, "share: the shared file carries the Cyrillic name", shares[1]);
      // the share is asked for within the tap itself (Safari opens the share sheet only then), and a second tap while
      // the first share is still open asks for nothing more
      {
        const r = await page.evaluate(() => {
          const before = window.__shares.length, real = navigator.share;
          let open; const held = new Promise((done) => { open = done; });
          Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: (d) => { window.__shares.push({ n: 1 }); return held; } });
          const btn = document.querySelector("#sheet-go");
          btn.click(); const inTap = window.__shares.length - before;
          btn.click(); const twice = window.__shares.length - before;
          open();
          return held.then(() => new Promise((done) => setTimeout(done, 0))).then(() => {
            Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: real });
            return { inTap, twice };
          });
        });
        ok(r.inTap === 1, "share: navigator.share is called inside the tap, with nothing awaited before it", r);
        ok(r.twice === 1, "share: a second tap while the share sheet is open shares nothing more", r);
        await page.evaluate(() => { window.__shares.pop(); });
      }
      // a share the browser refuses because one is already open is not an error either
      await page.evaluate(() => { window.__shareFail = "InvalidStateError"; });
      await page.click("#sheet-go"); await page.waitForTimeout(400);
      ok(downloads.length === 0 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show"))), "share: a share refused as already open saves nothing and says nothing");
      await page.evaluate(() => { window.__shares.pop(); });
      ok((await page.getAttribute("#sheet-go", "aria-busy")) === "false", "share: the ready button is not marked busy");
      // the person closes the share sheet: not an error
      await page.evaluate(() => { window.__shareFail = "AbortError"; });
      await page.click("#sheet-go"); await page.waitForTimeout(400);
      ok((await page.evaluate(() => window.__shares.length)) === 3 && downloads.length === 0 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show")))
        && (await page.textContent("#sheet-go")) === "Share PDF" && !(await page.isDisabled("#sheet-go")), "share: closing the share sheet shows no error and saves nothing; the button stays ready");
      // sharing refused for another reason: the file is saved instead, and the page says so
      // (a Latin name here: what the test browser calls a saved file with Cyrillic letters depends on the machine's locale)
      await page.fill("#sheet-who", "Zz Test Client One"); await ready(page, "Share PDF");
      await page.evaluate(() => { window.__shareFail = "NotAllowedError"; });
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#sheet-go")]);
      ok(dl.suggestedFilename() === "Delardi_Selection_Zz_Test_Client_One_" + day + ".pdf" && (await page.textContent("#toast")).includes("Sharing did not work"), "share: when sharing fails the PDF is saved instead, with a word about it", dl.suggestedFilename());
      // locking with the panel open drops the file
      const held = await page.evaluate(() => { const o = S.selSheet; lockDown(); return { file: o.file, pics: o.pics.size, state: S.selSheet }; });
      ok(held.file === null && held.pics === 0 && held.state === null, "share: locking lets go of the prepared file", held);
      ok(errors.length === 0, "share: no script errors on the way", errors);
      await ctx.close();
    }
    // Russian labels where sharing is on hand
    {
      const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 780 }, touch: true, mobile: true, init: () => {
        Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: () => true });
        Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: () => Promise.resolve() });
      } });
      await page.route("**/catalogue-photos/**", (route) => route.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
      await unlock(page);
      await openSel(page, [bare]);
      await setLangUI(page, "ru"); await settle(page);
      await openPanel(page);
      ok((await page.textContent("#sheet-go")) === "Готовим…" || (await page.textContent("#sheet-go")) === "Поделиться PDF", "share, Russian: the button waits or offers to share", await page.textContent("#sheet-go"));
      await ready(page, "Поделиться PDF");
      ok((await page.textContent("#sheet-hint")) === "PDF можно сразу отправить в Telegram или сохранить в „Файлы“.", "share, Russian: the hint", await page.textContent("#sheet-hint"));
      const fit = await page.evaluate(() => { const p = document.querySelector(".sel-sheet").getBoundingClientRect(); return [...document.querySelectorAll(".sel-sheet footer .btn")].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.left >= p.left && r.right <= p.right + 0.5 && b.scrollWidth <= b.clientWidth + 1; }) && document.documentElement.scrollWidth <= innerWidth; });
      ok(fit, "share, phone: the panel's buttons are 44 px tall and fit, in Russian");
      ok(errors.length === 0, "share, Russian: no script errors", errors);
      await ctx.close();
    }
  }
};
