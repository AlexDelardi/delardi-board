// The sale: lines, prices, discounts and their reasons, photos, Set total, and the guardrails.
// One of the files qa/test.js runs; alone:  node qa/test.js sale
const { fs, path, mock, PHOTOS, check, norm, fmtN, setup, scan, addLine, lineText, valOf, toPay, addPay, postEnabled,
  toReview, post, outcomeText, waitOutcome, noHScroll, smallButtons, chooseLang, shot, tid, actionTap, errorSaid } = require("./lib");

module.exports = async (run, browser) => {
  // ---------------------------------------------- wave 4.2a: price, reason, 40%, review
  // GUARD_SHOTS: a folder for the slice's screenshots (sale with a line above 10%, the review; 1280 EN and 390 RU).
  const GUARD_SHOTS = process.env.GUARD_SHOTS || "";
  // the whole screen in one picture: the viewport is made as tall as the page for the shot (the bar and the sale's foot
  // are sticky, so a full-page capture of a shorter viewport would draw them over the middle), then put back
  const gshot = async (page, name) => {
    if (!GUARD_SHOTS) return;
    fs.mkdirSync(GUARD_SHOTS, { recursive: true });
    const vp = page.viewportSize(), hh = await page.evaluate(() => document.documentElement.scrollHeight);
    if (hh > vp.height) { await page.setViewportSize({ width: vp.width, height: hh }); await page.waitForTimeout(100); }
    await page.screenshot({ path: path.join(GUARD_SHOTS, name + ".png") });
    if (hh > vp.height) await page.setViewportSize(vp);
  };
  const appText = (page) => page.evaluate(() => document.querySelector("#app").innerText);
  const stray = (txt) => /\bnull\b|\bundefined\b|NaN|\[object/.test(txt);
  const discOn = async (page, i, pct) => { const s = `#lines .line:nth-child(${i}) input.l-disc`; await page.fill(s, pct); await page.dispatchEvent(s, "change"); };
  // F2: the reason box is in sight the moment the till asks for it, and stays clear of the bottom bar.
  // Every corner and the middle of the box is what a finger there would touch, inside the window.
  const inSight = async (page, sel) => { await page.waitForTimeout(60); return page.$eval(sel, (n) => {
    const r = n.getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return `off the screen: ${Math.round(r.top)} to ${Math.round(r.bottom)} of ${innerHeight}`;
    for (const [x, y] of [[r.left + 3, r.top + 3], [r.right - 3, r.top + 3], [r.left + 3, r.bottom - 3], [r.right - 3, r.bottom - 3], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]) {
      const h = document.elementFromPoint(x, y);
      if (h !== n && !n.contains(h)) return "covered by " + (h && (h.id || h.className || h.tagName));
    }
    return "";
  }); };
  const D1 = "#lines .line:nth-child(1) input.l-disc";
  // ------------------------------------------------------------ wave 6, slice 6.7: a request that is never answered
  await run("search without an answer", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await actionTap(page, "search", (b, n) => (n === 1 ? "hold" : "pass"), 500);
    await scan(page, "2000000000031");
    const said = await errorSaid(page);
    check("search: no answer in the time limit is said", said === "The server did not answer. Try again.", said);
    await tap.late();
    await page.waitForTimeout(150);
    check("search: the late answer adds nothing", (await page.$$("#lines .line")).length === 0);
    await page.press("#q", "Enter");
    await page.waitForSelector("#lines .line");
    check("search: Enter again asks again and adds the piece", (await page.$$("#lines .line")).length === 1 && tap.n === 2);
    // the page's own limit is 20 seconds, for everything but the posting, which has its 30 seconds and its words
    const limits = await page.evaluate(async () => {
      window.__API_TIMEOUT_MS = undefined;
      const was = { fetch: window.fetch, setTimeout: window.setTimeout }, out = {};
      for (const a of ["search", "tickets", "ticket", "drafts", "suspend", "void", "cancel_draft", "reference", "set_mode", "post", "post_once", "post_check"]) {
        const set = [];
        window.setTimeout = (fn, ms) => { set.push(ms); return 0; };
        window.fetch = () => Promise.resolve(new Response("{}", { status: 200 }));
        await api(a, {}).catch(() => {});
        out[a] = set.join();
      }
      Object.assign(window, was);
      return out;
    });
    check("limit: 20 seconds for every request, none of these for the posting", Object.entries(limits).every(([a, ms]) => ms === (/^post/.test(a) ? "" : "20000")), JSON.stringify(limits));
    check("search without an answer: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // ------------------------------------------------------------ the sale
  await run("sale", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    // scan adds one
    await addLine(page, "2000000000031");
    check("scan adds one: one line", (await page.$$("#lines .line")).length === 1);
    const title = norm(await lineText(page, 1, ".l-title"));
    const spec = norm(await lineText(page, 1, ".l-spec"));
    check("scan adds one: the name alone, then brand, article, serial and size", title === "Move Uno Pavé Ring" && norm(await lineText(page, 1, ".l-meta")) === "Messika · ZZ-MS-0301 · ZZ.00.30001 · size 52",
      title + " / " + norm(await lineText(page, 1, ".l-meta")));
    check("scan adds one: metal and stones on a line of their own", spec === "White gold, Diamonds", spec);
    check("scan adds one: serial", /ZZ\.00\.30001/.test(await lineText(page, 1, ".l-serial")));
    check("scan adds one: price 31 500 000, Inventory's, shown and not typed (wave 4.2a)", norm(await lineText(page, 1, ".l-net")) === "31 500 000 so'm" &&
      !(await page.$("#lines input.l-price")) && !(await page.$("#lines .l-price input")));
    check("scan adds one: the box is cleared for the next scan", (await valOf(page, "#q")) === "");
    // the same piece again is refused
    await scan(page, "2000000000031");
    await page.waitForFunction(() => /already in this sale/i.test(document.querySelector("#toast").textContent)).catch(() => {});
    check("scan adds one: the same piece twice is refused", (await page.$$("#lines .line")).length === 1 &&
      /already in this sale/i.test(await page.textContent("#toast")));
    // (b) a single-match barcode scanned twice more (scanner double-fire): still one line
    await scan(page, "2000000000031");
    await scan(page, "2000000000031");
    await page.waitForTimeout(300);
    check("scan adds one: a double-fired scan still leaves one line", (await page.$$("#lines .line")).length === 1);

    // barcode many
    await scan(page, "2000000000024");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    const offs = await page.$$eval("#sugg .sg.off", (ns) => ns.map((n) => n.textContent));
    check("barcode many: three pieces listed", (await page.$$("#sugg .sg")).length === 3);
    check("barcode many: one greyed 'Sold'", offs.length === 1 && /Sold/.test(offs[0]), offs.join("|"));
    check("barcode many: Enter did not add any of them", (await page.$$("#lines .line")).length === 1);
    await page.click("#sugg button.sg >> nth=1");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("barcode many: clicking a sellable one adds it", /ZZ\.00\.2000[12]/.test(await lineText(page, 2, ".l-serial")));
    check("barcode many: the list closes", !(await page.isVisible("#sugg .sg")));
    // (a) the same shared barcode scanned again: the list opens again, nothing is added
    await scan(page, "2000000000024");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    await page.waitForTimeout(300);
    check("barcode many: a re-scan opens the list again, nothing added", (await page.$$("#lines .line")).length === 2);
    const left = await page.$$eval("#sugg button.sg", (ns) => ns.length);
    check("barcode many: the picked piece is greyed 'Already in this sale', the other still tappable",
      left === 1 && /Already in this sale/.test(await page.textContent("#sugg")), String(left));
    await page.press("#q", "Enter");
    await page.waitForTimeout(300);
    check("barcode many: Enter again still adds nothing", (await page.$$("#lines .line")).length === 2);
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });

    // a held piece and a piece in transit are greyed with their state in words
    await page.fill("#q", "Messika");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 3);
    const states = norm(await page.$$eval("#sugg .sg.off", (ns) => ns.map((n) => n.textContent).join(" | ")));
    check("search: suggestions as you type (debounced)", (await page.$$("#sugg .sg")).length === 3);
    check("search: a held piece says which suspended sale", /in suspended sale #7/.test(states), states);
    check("search: a piece in transit says so", /In transit/.test(states), states);
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });

    // the restyled New sale screen (Task 3)
    check("sale: title row has the Palatino title and the suspended sales", await page.evaluate(() => {
      const h = document.querySelector(".sale-head"), t = h && h.querySelector("h1.title");
      return !!t && t.textContent.trim() === "New sale" && /Palatino/.test(getComputedStyle(t).fontFamily) && !!h.querySelector("#suspended");
    }));
    check("sale: the lines' frame holds the search with the seller beside it; the right one the client, the summary, Suspend and Payment", await page.evaluate(() => {
      const l = document.querySelector("#sale-lines.frame"), r = document.querySelector("#sale-side.frame"), has = (n, ...s) => !!n && s.every((x) => n.querySelector(x));
      return has(l, "#q", "select#seller", "#lines") && has(r, ".client-slot", "#sum-n", "#sum-list", "#sum-disc", "#set-total", "#total.keynum", "#suspend", "#to-pay") &&
        getComputedStyle(r.querySelector("#total")).fontWeight !== "700";
    }));
    // the state of a piece: plain words, an icon for the two exceptions (guideline v4, "Stock state")
    const marks = () => page.$$eval("#sugg .sg .state", (ns) => ns.map((n) => n.textContent.trim() + (n.querySelector("svg") ? "+icon" : "") + (getComputedStyle(n).borderTopWidth === "0px" ? "" : "+box")));
    await page.fill("#q", "Armillas");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    const m1 = await marks();
    check("search: the states are plain words, no boxes", m1.includes("In stock") && m1.includes("Sold") && !(await page.$("#sugg .tag")), m1.join(" | "));
    await page.fill("#q", "Messika");
    await page.waitForFunction(() => /Glam/.test(document.querySelector("#sugg").textContent));
    const m2 = await marks();
    check("search: a suspended sale by its number, In transit with its icon", m2.includes("in suspended sale #7") && m2.includes("In transit+icon"), m2.join(" | "));
    const res = await page.evaluate(() => { const was = LANG; const p = { state: "reserved", piece_id: "zz" }; const n = stateMark(p), out = [n.textContent, !!n.querySelector("svg")]; LANG = "ru"; out.push(stateMark(p).textContent); LANG = was; return out.join(); });
    check("search: Reserved with a lock, «В резерве» as in Inventory", res === "Reserved,true,В резерве", res);
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });

    // discount
    await page.fill("#lines .line:nth-child(1) input.l-disc", "5");
    const net1 = norm(await lineText(page, 1, ".l-net"));
    check("discount: 5% on 31 500 000 gives 29 925 000", /29 925 000/.test(net1), net1);
    await page.click("#same-pct");
    check("discount: 'Same % for all lines' gives the second line 5%",
      (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "5" && /17 480 000/.test(norm(await lineText(page, 2, ".l-net"))),
      await valOf(page, "#lines .line:nth-child(2) input.l-disc"));
    check("discount: the total is the sum of nets", /47 405 000/.test(norm(await page.textContent("#total"))), norm(await page.textContent("#total")));
    // rounding as the database does: half away from zero, whole so'm (the price is Inventory's: the discount makes the half)
    check("discount: the button says which discount it gives", norm(await page.textContent("#same-pct")) === "5% for all lines", await page.textContent("#same-pct"));
    // a discount that cannot be read: its own sentence, tied to the field, and nothing of an earlier one is taken for it (VIS-21 F2)
    await page.fill("#lines .line:nth-child(2) input.l-disc", "7x");
    await page.keyboard.press("Tab");
    const sum0 = await page.textContent("#total");
    await page.click("#same-pct");
    const kept = await page.evaluate(() => { const n = document.querySelectorAll("#lines .l-disc")[1], e = document.getElementById(n.getAttribute("aria-describedby"));
      return { v: n.value, at: document.activeElement === n, bad: n.getAttribute("aria-invalid"), says: e && !e.hidden ? e.textContent : "", first: document.querySelectorAll("#lines .l-err:not([hidden])").length, why: document.querySelector("#sale-why").textContent }; });
    check("discount: one that cannot be read stays, is said under its line, and the button leads to it", kept.v === "7x" && kept.at && kept.bad === "true" && /at most four digits after the point/.test(kept.says) && kept.first === 1 &&
      /^Correct the discount of /.test(kept.why) && (await page.textContent("#total")) === sum0 && await page.isDisabled("#to-pay"), JSON.stringify(kept));
    await page.fill("#lines .line:nth-child(2) input.l-disc", "5");
    check("discount: corrected, the sentence goes", await page.evaluate(() => !document.querySelector("#lines .l-err:not([hidden])") && !document.querySelectorAll("#lines .l-disc")[1].hasAttribute("aria-describedby")) && await page.isEnabled("#to-pay"));
    await page.fill("#lines .line:nth-child(1) input.l-disc", "12.3457");
    const want = mock.netOf(31500000, "12.3457");       // 27 611 104.5 -> 27 611 105
    check("discount: rounding matches the server (half away from zero)", norm(await lineText(page, 1, ".l-net")).includes("27 611 105") && want === 27611105,
      norm(await lineText(page, 1, ".l-net")));
    check("reason: a line above 10% shows the reason box, and Payment waits for it", await page.isVisible("#discount-reason") &&
      (await page.$eval("#to-pay", (b) => b.disabled)) && /Write why the discount is above 10%/.test(await page.textContent("#sale-why")));
    await page.fill("#discount-reason", "Zz regular client");
    check("reason: typed, Payment is free again", !(await page.$eval("#to-pay", (b) => b.disabled)) && norm(await page.textContent("#sale-why")) === "");
    await page.fill("#lines .line:nth-child(1) input.l-disc", "5");
    check("reason: back at 10% or under, the box goes", !(await page.isVisible("#discount-reason")));
    await page.fill("#lines .line:nth-child(2) input.l-disc", "150");
    await page.dispatchEvent("#lines .line:nth-child(2) input.l-disc", "change");
    check("discount: capped at 99.9999", (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "99.9999",
      await valOf(page, "#lines .line:nth-child(2) input.l-disc"));
    // per-line seller
    await page.selectOption("#lines .line:nth-child(2) select.l-seller-pick", "Zz Rep B.");
    check("lines: a line can carry its own seller", await page.evaluate(() => S.sale.lines[1].seller === "Zz Rep B." && !S.sale.lines[0].seller));
    // remove
    await page.click("#lines .line:nth-child(2) .l-x");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("lines: ✕ removes a line", /29 925 000/.test(norm(await page.textContent("#total"))));
    check("seller: the select starts empty and offers the reps",
      (await valOf(page, "#seller")) === "" && (await page.$$eval("#seller option", (os) => os.map((o) => o.value))).includes("Zz Rep B."));
    await shot(page, "sale-1024x768");

    // post guard
    await page.click("#to-pay");
    await page.waitForSelector("#screen-pay");
    check("post guard: no seller → Post disabled", !(await postEnabled(page)));
    await page.selectOption("#seller", "Zz Rep A.");
    check("post guard: a seller but no client or walk-in → disabled", !(await postEnabled(page)));
    await page.click("#walk-in");
    await addPay(page, "cash", "29 924 999");
    check("post guard: Walk-in and payments short by 1 → disabled", !(await postEnabled(page)));
    check("post guard: Left to pay 1", /Left to pay 1$/.test(norm(await page.textContent("#pay-sum"))), norm(await page.textContent("#pay-sum")));
    await page.fill(".pay-row:nth-child(1) input.amt", "29925000");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("post guard: exact → enabled", await postEnabled(page));
    check("payment: amounts accept and show grouped digits", norm(await valOf(page, ".pay-row:nth-child(1) input.amt")) === "29 925 000");
    await page.fill(".pay-row:nth-child(1) input.amt", "29925001");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("post guard: overpaid by 1 → disabled", !(await postEnabled(page)));

    // split payment
    await page.click(".pay-row:nth-child(1) .p-x");
    await addPay(page, "cash", "20 000 000");
    await addPay(page, "uzcard", "9 925 000");
    const sum = norm(await page.textContent("#pay-sum"));
    check("split payment: Cash 20 000 000 + Uzcard 9 925 000 → Left to pay 0", /Paid 29 925 000/.test(sum) && /Left to pay 0\b/.test(sum), sum);
    check("split payment: the card row says Uzcard", /Uzcard/.test(await page.textContent(".pay-row:nth-child(2)")));
    check("split payment: Post enabled", await postEnabled(page));
    await page.fill("#fiscal", "ERA-0042");
    await shot(page, "pay-1024x768");

    // post
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post_once");
    const rc = norm(await page.textContent("#screen-receipt"));
    check("post: the receipt shows T-000001", /T-000001/.test(rc), rc);
    check("post: the receipt says TRAINING", /TRAINING/.test(rc), rc);
    check("post: the URL is #/receipt/<id>", /#\/receipt\/10000000-/.test(page.url()), page.url());
    check("post: each item shows its reference line and serial, in the detail style",
      await page.$$eval("#screen-receipt .rc-detail", (ds) => ds.some((d) => /^Ref\. /.test(d.textContent))
        && ds.some((d) => /^S\/N /.test(d.textContent))));
    check("post: what was sent — walk-in, seller label, lines, payments, Era number",
      !!sent && sent.sale.walk_in === true && !sent.sale.client_id && sent.sale.seller === "Zz Rep A." &&
      sent.sale.lines.length === 1 && sent.sale.lines[0].price_uzs === 31500000 && sent.sale.lines[0].discount_pct === 5 &&
      sent.sale.payments.length === 2 && sent.sale.payments[1].method === "card" && sent.sale.payments[1].card_type === "uzcard" &&
      sent.sale.fiscal_ref === "ERA-0042", JSON.stringify(sent && sent.sale));
    check("post: the logo is on the receipt", await page.$$eval("#screen-receipt img", (is) => is.some((i) => i.src.startsWith("data:image/png"))));
    await shot(page, "receipt-1024x768");
    await page.click("#new-sale");
    await page.waitForSelector("#screen-sale");
    check("post: New sale clears the sale", (await page.$$("#lines .line")).length === 0 && (await valOf(page, "#seller")) === "" &&
      (await page.getAttribute("#walk-in", "aria-pressed")) === "false");
    check("sale: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("sale long name", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000086");
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const b = document.querySelector("#to-pay").getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: b.width, bh: b.height, right: b.right };
    });
    check("sale: a 60-character piece name wraps inside 1024 wide", r.sw <= r.iw + 1 && r.bw > 0 && r.bh > 0 && r.right <= r.iw, JSON.stringify(r));
    check("sale: long name page has no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("photos and set total", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    // photos: in the search list and on the line; an empty frame when there is none or the file is missing
    await page.fill("#q", "Armillas");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    check("photo: a piece without one shows an empty frame in the list", (await page.$$("#sugg .sg .thumb.none")).length === 3 && (await page.$$("#sugg .sg .thumb img")).length === 0);
    await page.fill("#q", "");
    await addLine(page, "2000000000031");               // Messika ring, 31 500 000, has a photo
    const src = await page.getAttribute("#lines .line:nth-child(1) .thumb img", "src");
    check("photo: the line shows the design's photo", src === PHOTOS + "ZZ-MS-0301/all/1-zz-400.webp", src);
    await page.fill("#q", "ZZ.00.20001"); await page.press("#q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("photo: a line without one shows an empty frame", !!(await page.$("#lines .line:nth-child(2) .thumb.none")));
    await page.fill("#q", "Vanguard");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 1);
    await page.waitForFunction(() => !!document.querySelector("#sugg .sg .thumb.none") && !document.querySelector("#sugg .sg .thumb img"));
    check("photo: a missing file falls back to the empty frame", true);
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });
    const box = await page.$eval("#lines .line:nth-child(1) .thumb", (n) => { const r = n.getBoundingClientRect(); return [r.width, r.height]; });
    check("photo: the frame is a small square", box[0] === box[1] && box[0] >= 44 && box[0] <= 64, box.join("x"));

    // set total: 31 500 000 + 18 400 000 = 49 900 000 → 47 000 000
    await page.click("#set-total");
    await page.waitForSelector("#set-total-in");
    check("set total: the box says what the prices add up to and starts from the current total",
      /49 900 000/.test(norm(await page.textContent("#set-total-box .modal-body"))) && norm(await valOf(page, "#set-total-in")) === "49 900 000");
    await shot(page, "set-total-box");
    // closing the box without applying leaves the button where it was
    await page.click("#set-total-box-close");
    await page.waitForSelector("#set-total-in", { state: "detached" });
    check("set total: after closing the box the button is still there", !!(await page.$("button#set-total")) && /49 900 000/.test(norm(await page.textContent("#total"))));
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "50 000 000"); await page.click("#set-total-ok");
    check("set total: a total above the prices is refused, with the reason", /cannot be above the prices/.test(await page.textContent("#set-total-err")) && !!(await page.$("#set-total-in")));
    await page.fill("#set-total-in", ""); await page.click("#set-total-ok");
    check("set total: an empty total is refused", /Type the total/.test(await page.textContent("#set-total-err")));
    await page.fill("#set-total-in", "47 000 000"); await page.press("#set-total-in", "Enter");
    await page.waitForSelector("#set-total-in", { state: "detached" });
    const d1 = await valOf(page, "#lines .line:nth-child(1) input.l-disc"), d2 = await valOf(page, "#lines .line:nth-child(2) input.l-disc");
    const n1 = Number(norm(await lineText(page, 1, ".l-net")).replace(/\D/g, "")), n2 = Number(norm(await lineText(page, 2, ".l-net")).replace(/\D/g, ""));
    await shot(page, "set-total-applied");
    check("set total: the total is exactly what was typed", /47 000 000/.test(norm(await page.textContent("#total"))) && n1 + n2 === 47000000, n1 + " + " + n2);
    check("set total: both lines get the same discount (to the rounding)", d1 === "5.8116" && Math.abs(Number(d2) - 5.8116) <= 0.0002, d1 + " / " + d2);
    check("set total: the first line is its price less the discount", n1 === mock.netOf(31500000, "5.8116"), String(n1));
    // typing a discount on a line returns that line to price less discount
    await page.fill("#lines .line:nth-child(2) input.l-disc", "10");
    check("set total: typing a discount on a line recalculates that line", /16 560 000/.test(norm(await lineText(page, 2, ".l-net"))), norm(await lineText(page, 2, ".l-net")));
    // an awkward total, then post it: the server takes the exact line totals
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "46 999 999"); await page.click("#set-total-ok");
    await page.waitForSelector("#set-total-in", { state: "detached" });
    check("set total: an awkward total is met exactly too", /46 999 999/.test(norm(await page.textContent("#total"))), norm(await page.textContent("#total")));
    // suspend and resume keeps the exact total and the photo
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 0);
    await page.click("#suspended"); await page.waitForSelector("#drafts .draft");
    check("set total: the suspended sale shows the exact total", /46 999 999/.test(norm(await page.textContent("#drafts"))), norm(await page.textContent("#drafts")));
    await page.click("#drafts .draft .draft-resume");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("set total: resumed with the exact total and the photo", /46 999 999/.test(norm(await page.textContent("#total"))) && !!(await page.$("#lines .line:nth-child(1) .thumb img")));
    await toPay(page);
    await addPay(page, "cash", "46 999 999");
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#new-sale");
    const sent = mock.state.calls.find((c) => c.action === "post_once");
    check("set total: the sale posts at the typed total, with the exact line totals sent",
      !!sent && sent.sale.lines.reduce((a, l) => a + (l.net_uzs || mock.netOf(l.price_uzs, String(l.discount_pct))), 0) === 46999999 && sent.sale.lines.some((l) => l.net_uzs > 0),
      JSON.stringify(sent && sent.sale.lines));
    // one line: Set total is offered, Same % is not
    await page.click("#new-sale");
    await addLine(page, "ZZ.00.20002");
    check("set total: offered on a single line, without 'Same %'", !!(await page.$("#set-total")) && !(await page.$("#same-pct")));
    check("photos and set total: nothing foreign asked for, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join());
    await ctx.close();
  });
  await run("guardrails: a seller without Manage the till", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" });
    await addLine(page, "2000000000031");
    await addLine(page, "ZZ.00.20001");
    check("guard: the line shows the Inventory price; there is nothing to type it in", norm(await lineText(page, 2, ".l-net")) === "18 400 000 so'm" &&
      (await page.$$("#lines input")).length === 2 && /Inventory/.test(await page.getAttribute("#lines .line:nth-child(1) .l-net", "title")));
    check("guard: at 0% no reason box and no 40% message", !(await page.isVisible("#discount-reason")) && !(await page.isVisible("#over40")));
    await discOn(page, 1, "15");
    check("guard: above 10% the reason box shows, Payment waits, the line under the total says why",
      await page.isVisible("#discount-reason") && (await page.$eval("#to-pay", (b) => b.disabled)) && norm(await page.textContent("#sale-why")) === "Write why the discount is above 10%.");
    check("guard: the box says the administrator sees it", /administrator sees it/.test(await page.textContent("#reason-box")));
    await page.fill("#discount-reason", "Zz birthday of a regular client");
    check("guard: with a reason, Payment is free", !(await page.$eval("#to-pay", (b) => b.disabled)));
    await discOn(page, 2, "45");
    check("guard: above 40% the plain message shows for a person without the right, Payment stays open",
      await page.isVisible("#over40") && norm(await page.textContent("#over40")) === "A discount above 40% can be posted only by the administrator. You can still suspend this sale." &&
      !(await page.$eval("#to-pay", (b) => b.disabled)));
    check("guard: no stray null or undefined on the sale", !stray(await appText(page)), await appText(page));
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#walk-in");
    // payment and the review: Post is held, with the same message
    await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
    const total = await page.evaluate(() => saleTotal());
    check("guard: the total is the Inventory prices less the discounts", total === mock.netOf(31500000, "15") + mock.netOf(18400000, "45"), String(total));
    await addPay(page, "cash", String(total));
    check("guard: the payment shows the 40% message too", await page.isVisible("#screen-pay #over40"));
    await toReview(page);
    const rv = norm(await page.textContent("#screen-review"));
    check("review: pieces, list prices, discounts, nets, the reason, total, seller, client, payment",
      (await page.$$("#review-lines tbody tr")).length === 2 && /Messika · Move Uno Pavé Ring/.test(rv) && /ZZ\.00\.30001/.test(rv) && /31 500 000/.test(rv) && /18 400 000/.test(rv) &&
      /15%/.test(rv) && /45%/.test(rv) && rv.includes(fmtN(mock.netOf(31500000, "15"))) && rv.includes(fmtN(mock.netOf(18400000, "45"))) &&
      norm(await page.textContent("#review-reason dd")) === "Zz birthday of a regular client" && norm(await page.textContent("#review-total")).startsWith(fmtN(total)) &&
      norm(await page.textContent("#review-seller dd")) === "Zz Rep A." && norm(await page.textContent("#review-client dd")) === "Walk-in" &&
      /Cash/.test(await page.textContent("#review-pays")) && norm(await page.textContent("#review-pays")).includes(fmtN(total)), rv);
    check("review: Post is disabled for a person without Manage the till, saying why",
      (await page.$eval("#post", (b) => b.disabled)) && /can be posted only by the administrator/.test(await page.textContent("#screen-review #over40")) &&
      (await page.$$("#screen-review #over40")).length === 1 && norm(await page.textContent("#review-why")) === "");
    check("review: no stray null or undefined", !stray(await appText(page)), await appText(page));
    await gshot(page, "review-over-40pct-no-right-1280-en");
    // Back keeps everything
    await page.click("#back"); await page.waitForSelector("#screen-sale");
    check("review: Back returns to the sale with everything kept",
      (await page.$$("#lines .line")).length === 2 && (await valOf(page, "#lines .line:nth-child(1) input.l-disc")) === "15" && (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "45" &&
      (await valOf(page, "#discount-reason")) === "Zz birthday of a regular client" && (await valOf(page, "#seller")) === "Zz Rep A." &&
      (await page.getAttribute("#walk-in", "aria-pressed")) === "true" && (await page.evaluate(() => S.sale.payments.length)) === 1);
    // a person without the right can still suspend, resume and edit such a sale
    mock.state.calls.length = 0;
    await page.click("#suspend");
    await page.waitForFunction(() => S.sale.lines.length === 0);
    const susp = mock.state.calls.find((c) => c.action === "suspend");
    check("guard: Suspend works above 40%, with the reason and the Inventory prices", !!susp && susp.sale.discount_reason === "Zz birthday of a regular client" &&
      susp.sale.lines[0].price_uzs === 31500000 && susp.sale.lines[1].discount_pct === 45, JSON.stringify(susp && susp.sale));
    await page.click("#suspended"); await page.waitForSelector(".draft-resume");
    await page.click(".draft-resume"); await page.waitForFunction(() => S.sale.lines.length === 2);
    await page.waitForSelector("#discount-reason");
    check("guard: Resume brings back the reason and the discounts", (await valOf(page, "#discount-reason")) === "Zz birthday of a regular client" &&
      (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "45" && await page.isVisible("#over40"));
    await discOn(page, 2, "30");
    check("guard: at 40% or under the message goes", !(await page.isVisible("#over40")));
    await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
    await page.evaluate(() => { S.sale.payments = [{ method: "cash", card_type: null, amount: saleTotal() }]; renderAll(); });
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post_once");
    check("guard: the post carries the reason once, the Inventory prices and the draft", !!sent && sent.sale.discount_reason === "Zz birthday of a regular client" &&
      sent.sale.lines.every((l, i) => l.price_uzs === [31500000, 18400000][i]) && sent.sale.draft_id > 0, JSON.stringify(sent && sent.sale));
    check("guard: the reason is not on the receipt", !/birthday/.test(await page.textContent("#screen-receipt")));
    const tid = mock.state.tickets[mock.state.tickets.length - 1].ticket.ticket_id;
    await page.evaluate((id) => { location.hash = "#/ticket/" + id; }, tid);
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("guard: the ticket view shows the reason", /Discount reason\s*Zz birthday of a regular client/.test(norm(await page.textContent("#screen-ticket .tk-meta"))), norm(await page.textContent("#screen-ticket .tk-meta")));
    check("guard: the receipt text has no reason", !/birthday/.test(mock.state.tickets[mock.state.tickets.length - 1].ticket.receipt_text));
    check("guard (rep): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("guardrails: the administrator, a changed price, no price", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await addLine(page, "2000000000031");
    await discOn(page, 1, "50");
    check("guard: with Manage the till no 40% message", !(await page.isVisible("#over40")));
    await page.fill("#discount-reason", "Zz display piece");
    await toPay(page);
    await addPay(page, "cash", String(mock.netOf(31500000, "50")));
    await toReview(page);
    check("review: Post is open for the administrator", !(await page.$eval("#post", (b) => b.disabled)) && norm(await page.textContent("#review-why")) === "");
    await page.click("#post"); await page.waitForSelector("#screen-receipt .receipt");
    check("guard: the administrator posts above 40%", mock.state.tickets.some((x) => x.ticket.discount_reason === "Zz display piece"));
    // the price changed in Inventory while the piece was on the sale: refused, saying so, the sale kept
    await page.click("#new-sale"); await page.waitForSelector("#screen-sale");
    await addLine(page, "ZZ.00.20001");
    mock.repriceBehind("ZZ.00.20001", 19000000);
    await toPay(page);
    await addPay(page, "cash", "18 400 000");
    await post(page);
    await waitOutcome(page, /in Inventory/);
    check("guard: a price changed in Inventory is refused with a plain sentence, the review kept",
      /The price of piece ZZ\.00\.20001 is 19 000 000 so'm in Inventory\. Remove the piece and add it again\./.test(await outcomeText(page)) && !!(await page.$("#screen-review")), await outcomeText(page));
    // a piece without a price cannot go on
    await page.click("#back"); await page.waitForSelector("#screen-sale");
    await page.click("#lines .line:nth-child(1) .l-x");
    await addLine(page, "ZZ.00.70001");
    check("guard: a piece without a price says so and holds Payment back", norm(await lineText(page, 1, ".l-net")) === "no price" &&
      (await page.$eval("#to-pay", (b) => b.disabled)) && /no price in Inventory/.test(await page.textContent("#sale-why")));
    check("guard (admin): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("guardrails: contract", async () => {
    mock.reset();
    const tok = mock.signIn("rep").token, p = mock.state.pieces.find((x) => x.serial === "ZZ.00.30001");
    const sale = (pct, reason, price) => ({ walk_in: true, seller: "Zz Rep A.", discount_reason: reason, lines: [{ piece_id: p.piece_id, price_uzs: price || 31500000, discount_pct: pct }],
      payments: [{ method: "cash", amount: mock.netOf(price || 31500000, String(pct)) }] });
    let [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(12) });
    check("contract: above 10% without a reason is refused", s === 400 && /needs a reason/.test(b.error), JSON.stringify(b));
    [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(41, "Zz") });
    check("contract: above 40% without Manage the till is refused", s === 403 && /Only the administrator/.test(b.error), JSON.stringify(b));
    [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(0, null, 30000000) });
    check("contract: a typed price is refused", s === 409 && /in Inventory/.test(b.error), JSON.stringify(b));
    [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(40, "Zz") });
    check("contract: 40% exactly with a reason posts for anyone", s === 200, JSON.stringify(b));
  });
  // every width, English and Russian: the sale with a line above 10% (and above 40%, no right) and the review
  for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
    for (const lang of ["en", "ru"]) {
      await run(`guardrails layout ${w} ${lang}`, async () => {
        const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "rep" });
        if (lang === "ru") await chooseLang(page, "ru");
        await addLine(page, "2000000000031");
        await addLine(page, "ZZ.00.20001");
        await discOn(page, 1, "15");
        await discOn(page, 2, "45");
        await page.fill("#discount-reason", lang === "ru" ? "Zz день рождения постоянного клиента" : "Zz birthday of a regular client");
        await page.selectOption("#seller", "Zz Rep A.");
        await page.click("#walk-in");
        const L = `${w} ${lang}: `;
        const label = norm(await page.textContent("#reason-box .lbl"));
        check(L + "the reason box and the 40% message, in the screen's language", await page.isVisible("#discount-reason") && await page.isVisible("#over40") &&
          (lang === "ru" ? label === "Почему скидка больше 10%?" && /только администратор/.test(await page.textContent("#over40")) : label === "Why is the discount above 10%?"), label);
        check(L + "sale: no sideways scroll", await noHScroll(page));
        check(L + "sale: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "sale: the reason box is at least 44 px high", await page.$eval("#discount-reason", (n) => n.getBoundingClientRect().height >= 44));
        check(L + "sale: no stray null or undefined", !stray(await appText(page)), await appText(page));
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) await gshot(page, `sale-over-10pct-${w}-${lang}`);
        await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
        await page.evaluate(() => { S.sale.payments = [{ method: "card", card_type: "humo", amount: saleTotal() }]; renderAll(); });
        await toReview(page);
        const head = norm(await page.textContent("#screen-review h1"));
        check(L + "review: the heading in the screen's language", head === (lang === "ru" ? "Проверьте продажу" : "Review the sale"), head);
        check(L + "review: Post in the screen's language, held back by the 40% rule", norm(await page.textContent("#post")) === (lang === "ru" ? "Провести продажу" : "Post sale") &&
          (await page.$eval("#post", (b) => b.disabled)));
        check(L + "review: no sideways scroll", await noHScroll(page));
        check(L + "review: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "review: no stray null or undefined", !stray(await appText(page)), await appText(page));
        check(L + "review: every line's list price, discount and net are on screen", await page.$$eval("#review-lines tbody tr", (rs) => rs.every((r) => {
          const tds = [...r.querySelectorAll("th, td")], rr = r.getBoundingClientRect();
          return tds.length === 4 && tds.every((d) => { const b = d.getBoundingClientRect(); return b.width > 0 && b.right <= window.innerWidth + 1 && b.top >= rr.top - 1 && b.bottom <= rr.bottom + 1; }); })));
        check(L + "review: the lines do not overlap one another", await page.$$eval("#review-lines tbody tr", (rs) => rs.every((r, i) => i === 0 || r.getBoundingClientRect().top >= rs[i - 1].getBoundingClientRect().bottom - 1)));
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) await gshot(page, `review-${w}-${lang}`);
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  await run("lines tools", async () => {
    // the equal-discount button and Set total: each label inside its own button, the buttons apart, all on the screen
    for (const lang of ["en", "ru"]) for (const w of [360, 390]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: 740 }, { touch: true });
      if (lang === "ru") await chooseLang(page, "ru");
      await addLine(page, "2000000000031");
      await addLine(page, "ZZ.00.20001");
      await page.waitForSelector("#same-pct");
      const g = await page.evaluate(() => ["#same-pct", "#set-total"].map((s) => { const n = document.querySelector(s), r = n.getBoundingClientRect(), k = document.createRange(); k.selectNodeContents(n); const t = k.getBoundingClientRect(); return { w: r.width, l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height, tl: t.left - r.left, tr: r.right - t.right, tt: t.top - r.top, tb: r.bottom - t.bottom }; }));
      const [a, b] = g, apart = b.l - a.r >= 7.5 || b.t - a.b >= 7.5;
      check(`lines tools ${w} ${lang}: both labels inside their buttons, 8 px apart, 44 px high, on the screen`,
        apart && g.every((x) => x.h >= 44 && x.l >= 16 && x.r <= w - 16 + 0.5 && x.tl >= 8 && x.tr >= 8 && x.tt >= 0 && x.tb >= 0) && await noHScroll(page), JSON.stringify(g));
      check(`lines tools ${w} ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });
  for (const [w, h] of [[768, 1024], [1024, 768], [1180, 820], [390, 844]]) {
    for (const lang of ["en", "ru"]) {
      await run(`reason in sight ${w} ${lang}`, async () => {
        const L = `reason in sight ${w} ${lang}: `;
        const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: w < 1180 });
        if (lang === "ru") await page.evaluate(() => setLang("ru"));
        await addLine(page, "2000000000031");
        await page.click(D1);
        await page.keyboard.type("15");
        const s1 = await inSight(page, "#discount-reason"), s2 = await inSight(page, "#reason-box .lbl");
        check(L + "one piece: the box and its question are in sight as soon as 15% is typed", !s1 && !s2, s1 + " / " + s2);
        check(L + "the focus and what was typed stay in the discount field", await page.$eval(D1, (n) => n === document.activeElement && n.value === "15"));
        check(L + "the discount field is still in sight", !(await inSight(page, D1)), await inSight(page, D1));
        await page.keyboard.type(".5");
        check(L + "typing goes on in the same field", (await valOf(page, D1)) === "15.5" && await page.evaluate(() => S.sale.lines[0].discount_pct === 15.5));
        await page.click("#discount-reason");
        await page.keyboard.type("Zz regular client");
        check(L + "the reason typed: Payment opens", !(await page.$eval("#to-pay", (b) => b.disabled)));
        await page.fill(D1, "5");
        check(L + "10% or less: the box goes", !(await page.isVisible("#reason-box")));
        await page.fill(D1, "12");
        check(L + "above 10% again: the box is back in sight with the same words", !(await inSight(page, "#discount-reason")) && (await valOf(page, "#discount-reason")) === "Zz regular client", await inSight(page, "#discount-reason"));
        // several pieces, the discount on the first
        await page.fill(D1, ""); await page.dispatchEvent(D1, "change");
        await page.evaluate(() => { S.sale.discount_reason = ""; });
        for (const c of ["ZZ.00.20001", "ZZ.00.80001"]) await addLine(page, c);
        await page.evaluate(() => scrollTo(0, 0));
        await page.click(D1);
        await page.keyboard.type("20");
        if (w < 600) {   // a phone: the page never leaves the field being typed in; the box comes once the typing is over
          const y0 = await page.evaluate(() => scrollY);
          check(L + "three pieces: the discount field stays in sight while it is typed in", !(await inSight(page, D1)), await inSight(page, D1));
          await page.keyboard.type(".5"); await page.waitForTimeout(80);
          check(L + "three pieces: typing on moves nothing", (await page.evaluate(() => scrollY)) === y0 && (await valOf(page, D1)) === "20.5");
          await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
          check(L + "three pieces: the focus stays in the field", await page.$eval(D1, (n) => n === document.activeElement && n.value === "20"));
          await page.$eval(D1, (n) => n.blur()); await page.waitForTimeout(320);
        }
        const s3 = await inSight(page, "#discount-reason");
        check(L + "three pieces, the discount on the first: the box is in sight", !s3, s3);
        if (w >= 600) check(L + "three pieces: the focus stays in the discount field", await page.$eval(D1, (n) => n === document.activeElement && n.value === "20"));
        if (w >= 600) check(L + "three pieces: the discount field is still in sight", !(await inSight(page, D1)), await inSight(page, D1));
        // from 900 px it stands in the pinned right frame: in sight wherever the page is scrolled to (below, it is under the lines)
        if (w >= 900) {
          const covered = [];
          for (let y = 0; y <= 1200; y += 100) { await page.evaluate((y) => scrollTo(0, y), y); const c = await inSight(page, "#discount-reason"); if (c) covered.push(y + ": " + c); }
          check(L + "wherever the page is scrolled, the box stays in sight", covered.length === 0, covered.join(" | "));
        }
        // the same discount given to every line by the button draws the screen again: in sight as well
        await page.evaluate(() => { S.sale.lines.forEach((l) => { l.discount_pct = 0; }); renderAll(); S.lastPct = 20; scrollTo(0, 0); });
        await page.click("#same-pct");
        check(L + "Same % for all lines: the box is in sight", !(await inSight(page, "#discount-reason")), await inSight(page, "#discount-reason"));
        check(L + "no sideways scroll", await noHScroll(page));
        check(L + "buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  // ------------------------------------------------------------ the new look (slice 6.4, task B2)
  const V4 = require("../../../qa/lib/v4checks.cjs");
  const LONG = ["2000000000031", "2000000000048", "2000000000086", "ZZ.00.20001", "ZZ.00.20002"];
  const at = (page, sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; });
  await run("sale columns and bar", async () => {
    for (const lang of ["en", "ru"]) for (const [w, h] of [[360, 640], [390, 844], [600, 900], [768, 1024], [899, 700], [900, 700], [1024, 768], [1280, 800], [1850, 1000]]) {
      const L = `sale ${w} ${lang}: `, { ctx, page, errors } = await setup(browser, { width: w, height: h });
      if (lang === "ru") await page.evaluate(() => { setLang("ru"); renderAll(); });
      for (const c of LONG) await addLine(page, c);
      await page.selectOption("#seller", "Zz Rep A.");
      await discOn(page, 2, "5");
      await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
      const a = await at(page, "#sale-lines"), b = await at(page, "#sale-side");
      if (w >= 900) {
        check(L + "two frames beside each other, 3 to 2, 16 px apart", Math.abs(a.w / b.w - 1.5) < 0.01 && Math.round(b.l - a.r) === 16 && Math.abs(a.t - b.t) < 1, JSON.stringify([a, b]));
        const lost = [];
        for (let y = 0; y <= 1000; y += 200) { await page.evaluate((y) => scrollTo(0, y), y); for (const s of ["#total", "#to-pay", "#suspend"]) { const c = await inSight(page, s); if (c) lost.push(y + " " + s + " " + c); } }
        check(L + "the total, Suspend and Payment stay in sight on a long sale", !lost.length, lost.join(" | "));
      } else {
        check(L + "one column", b.t >= a.b && Math.abs(a.w - b.w) < 1, JSON.stringify([a, b]));
        const f = await V4.bottomBar(page, { main: "#sale-body", bottomBar: { sel: "#sale-foot", rows: w < 600 ? 2 : 1, maxH: 120, safeArea: true, upTo: 899 } });
        const bar = await at(page, "#sale-foot");
        check(L + "the bar is as wide as the window, at its bottom, at most 120 px, and hides neither the focus nor the last row", !f.length && bar.l === 0 && bar.w === w, JSON.stringify([f, bar]));
        const g = await page.evaluate(() => ["#total", "#suspend", "#to-pay"].every((s) => document.querySelector("#sale-foot").contains(document.querySelector(s))) && !document.querySelector("#sale-foot #sale-why, #sale-foot .reason-box"));
        check(L + "the bar holds the total, Suspend and Payment, nothing else", g);
      }
      check(L + "Payment is 52 px high", (await at(page, "#to-pay")).h === 52, JSON.stringify(await at(page, "#to-pay")));
      const spill = await page.evaluate(() => [...document.querySelectorAll("#screen-sale .line *, #sale-side *, #sale-foot *")].filter((n) => n.getClientRects().length && !n.closest(".sr-only, svg, option") && n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0 && getComputedStyle(n).display !== "inline" && !(n.matches("select, .lbl"))).map((n) => n.className || n.tagName));
      check(L + "nothing is cut, no sideways scroll", !spill.length && await noHScroll(page), spill.join());
      check(L + "buttons at least 44 px, no script errors", !(await smallButtons(page)).length && !errors.length, (await smallButtons(page)).concat(errors).join());
      await ctx.close();
    }
  });
  await run("sale turned", async () => {
    // an iPad turned while the reason is typed: the same box, the same words, the focus kept; 899 and 900 on either side
    const { ctx, page, errors } = await setup(browser, { width: 1180, height: 820 }, { touch: true });
    await addLine(page, "2000000000031");
    await discOn(page, 1, "15");
    await page.click("#discount-reason"); await page.keyboard.type("Zz half");
    const where = () => page.evaluate(() => [document.activeElement.id, document.querySelector("#discount-reason").value, !!document.querySelector("#sale-side #reason-box"), !!document.querySelector("#sale-lines #reason-box"),
      !!document.querySelector("#sale-side #to-pay"), document.querySelectorAll("#to-pay, #total, #suspend, #sale-why").length].join());
    const land = await where();
    await page.setViewportSize({ width: 820, height: 1180 }); await page.waitForTimeout(100);
    const port = await where();
    await page.setViewportSize({ width: 1180, height: 820 }); await page.waitForTimeout(100);
    check("turned: the parts move, the focus and the words stay", land === "discount-reason,Zz half,true,false,true,4" && port === "discount-reason,Zz half,false,true,false,4" && (await where()) === land, [land, port, await where()].join(" | "));
    check("turned: no script errors", !errors.length, errors.join());
    await ctx.close();
  });
  await run("sale keyboard", async () => {
    // a touch screen's keyboard: Chromium has none here, so the seen part of the window is made lower as an iPad does it
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    for (const c of LONG.slice(0, 3)) await addLine(page, c);
    const kb = (h) => page.evaluate((h) => { const v = window.visualViewport; Object.defineProperty(v, "height", { configurable: true, get: () => h }); v.dispatchEvent(new Event("resize")); }, h);
    const pos = () => page.$eval("#sale-foot", (n) => getComputedStyle(n).position);
    await page.focus(D1);
    check("keyboard: a field with the focus and no keyboard on screen (a scanner) keeps the bar", (await pos()) === "sticky");
    const y0 = await page.evaluate(() => [scrollY, document.querySelector("#sale-lines").getBoundingClientRect().top].join());
    await kb(500);
    check("keyboard open: the bar is not pinned over the field, and nothing moves", (await pos()) === "static" && (await page.evaluate(() => [scrollY, document.querySelector("#sale-lines").getBoundingClientRect().top].join())) === y0);
    await kb(844);
    check("keyboard shut: the bar is back", (await pos()) === "sticky");
    // where the window itself gets lower (some Android browsers)
    await page.focus(D1);
    await page.evaluate(() => { delete window.visualViewport.height; });
    await page.setViewportSize({ width: 390, height: 480 }); await page.waitForTimeout(80);
    check("keyboard that makes the window lower: the same", (await pos()) === "static" && (await page.$eval(D1, (n) => n === document.activeElement)));
    await page.$eval(D1, (n) => n.blur());
    check("keyboard: the typing over, the bar is back", (await pos()) === "sticky");
    check("keyboard: no script errors", !errors.length, errors.join());
    await ctx.close();
  });
  await run("seller of a piece is whole", async () => {      // slice 6.7: "Same as the sa" at every width
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    for (const c of LONG.slice(0, 2)) await addLine(page, c);
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), lang);
      const cut = [];
      for (const w of [360, 390, 600, 768, 899, 900, 1023, 1024, 1180, 1280, 1440, 1850]) {
        await page.setViewportSize({ width: w, height: 800 });
        // the text must fit at 16 px too, and beside it the browser keeps up to 22 px for its arrow
        cut.push(...await page.$$eval(".l-seller-pick", (ns, w) => ns.map((n) => {
          const cs = getComputedStyle(n), c = document.createElement("canvas").getContext("2d");
          c.font = `${cs.fontWeight} ${Math.max(16, parseFloat(cs.fontSize))}px ${cs.fontFamily}`;
          const need = c.measureText(n.selectedOptions[0].textContent).width + 22, room = n.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          return need > room + 0.5 ? `${w}: ${Math.round(need)} in ${Math.round(room)}` : "";
        }).filter(Boolean), w));
        const level = await page.$$eval(".l-seller-pick", (ns) => new Set(ns.map((n) => Math.round(n.getBoundingClientRect().width))).size === 1);
        if (!level && w !== 900) cut.push(w + ": not level from line to line");      // at 900 px a line with a longer price gives a few px
      }
      check(`seller of a piece ${lang}: the text is whole at every width, the pickers of all lines as wide`, cut.length === 0, cut.join("; "));
    }
    check("seller of a piece: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // slice 6.7, second round: the seller of the sale, and the store's shared list in both pickers
  await run("seller of the sale is whole", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    for (const c of LONG.slice(0, 2)) await addLine(page, c);
    // the page hears of a new width with the next frame
    const wide = async (w) => { await page.setViewportSize({ width: w, height: 800 }); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); };
    for (const lang of ["en", "ru"]) for (const seller of ["", "Shared (store)"]) {
      await page.evaluate(([l, s]) => { LANG = l; S.sale.seller = s; renderAll(); }, [lang, seller]);
      const cut = [], words = new Set();
      for (const w of [360, 390, 600, 768, 899, 900, 1023, 1024, 1180, 1280, 1440, 1850]) {
        await wide(w);
        const r = await page.evaluate(() => [...document.querySelectorAll("#seller, .l-seller-pick")].map((n) => {
          const cs = getComputedStyle(n), c = document.createElement("canvas").getContext("2d"), t = n.selectedOptions[0].textContent;
          c.font = `${cs.fontWeight} ${Math.max(16, parseFloat(cs.fontSize))}px ${cs.fontFamily}`;
          return { id: n.id || "line", t, need: c.measureText(t).width + 22, room: n.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), h: n.getBoundingClientRect().height };
        }));
        words.add(r[0].t);
        cut.push(...r.filter((x) => x.need > x.room + 0.5 || x.h < 43.5).map((x) => `${w} ${x.id} «${x.t}»: ${Math.round(x.need)} in ${Math.round(x.room)}`));
      }
      check(`seller of the sale ${lang} ${seller || "none"}: the text is whole at every width`, cut.length === 0, cut.join("; "));
      if (!seller) check(`seller of the sale ${lang}: the long words where there is room, the short ones where there is none`, [...words].sort().join("|") === (lang === "ru" ? "Выберите продавца…|Продавец…" : "Choose the seller…|Seller…"), [...words].join("|"));
    }
    // an iPad turned: the words follow, what was chosen stays
    await page.evaluate(() => { LANG = "ru"; S.sale.seller = ""; renderAll(); });
    await wide(900);
    await page.selectOption("#seller", "Shared (store)");
    await wide(1180);
    check("seller of the sale: turned, the seller chosen stays", await page.evaluate(() => S.sale.seller === "Shared (store)" && document.querySelector("#seller").value === "Shared (store)" && document.querySelector("#seller").selectedOptions[0].textContent === "Общий список (бутик)"));
    check("seller of the sale: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("sellers of the pieces", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    for (const c of LONG.slice(0, 3)) await addLine(page, c);
    const shows = () => page.$$eval(".l-seller-pick", (ns) => ns.map((n) => n.selectedOptions[0].textContent).join(" | "));
    const held = () => page.evaluate(() => S.sale.lines.map((l) => l.seller || "").join("|"));
    check("sellers: none chosen for the sale yet, the pieces say so", (await shows()) === "As the sale | As the sale | As the sale", await shows());
    await page.selectOption("#seller", "Zz Rep A.");
    check("sellers: every piece shows the sale's seller, and the data stays empty", (await shows()) === "Zz Rep A. | Zz Rep A. | Zz Rep A." && (await held()) === "||", await shows());
    await page.selectOption("#lines .line:nth-child(2) .l-seller-pick", "Zz Rep B.");
    check("sellers: one piece differs; its list leads back", (await held()) === "|Zz Rep B.|" && await page.evaluate(() => document.querySelectorAll(".l-seller-pick")[1].options[0].textContent === "As the sale: Zz Rep A."));
    const other = await page.$$eval("#seller option", (os) => os.map((o) => o.value).find((v) => v && !/Rep [AB]/.test(v)));
    await page.selectOption("#seller", other);
    check("sellers: the sale's seller changed: the others follow, that piece stays", (await shows()) === `${other} | Zz Rep B. | ${other}` && (await held()) === "|Zz Rep B.|", await shows());
    await page.selectOption("#seller", "Zz Rep B.");
    await page.selectOption("#seller", other);
    check("sellers: the sale's seller was that piece's for a while: the piece keeps its own", (await held()) === "|Zz Rep B.|", await held());
    mock.state.calls.length = 0;
    await page.click("#suspend"); await page.waitForFunction(() => !S.sale.lines.length);
    const sent = mock.state.calls.find((c) => c.action === "suspend");
    check("sellers: only the piece that differs is sent with a seller", sent.sale.seller === other && sent.sale.lines.map((l) => l.seller || "").join("|") === "|Zz Rep B.|", JSON.stringify(sent.sale));
    await page.click("#suspended"); await page.click(".draft-resume"); await page.waitForSelector(".resumed");
    check("sellers: resumed as they were", (await held()) === "|Zz Rep B.|" && (await shows()) === `${other} | Zz Rep B. | ${other}`, await shows());
    await page.selectOption("#lines .line:nth-child(2) .l-seller-pick", "");
    check("sellers: back to the sale's", (await held()) === "||" && (await shows()) === `${other} | ${other} | ${other}`);
    // the store's shared list in Russian, everywhere on screen; the value stays the server's (VIS-21 F4). F3: the payment names the piece's own seller
    await page.selectOption("#lines .line:nth-child(2) .l-seller-pick", "Zz Rep B.");
    await page.evaluate(() => setLang("ru"));
    const ruAll = await page.evaluate(() => [...document.querySelectorAll("#seller option, .l-seller-pick option")].map((o) => o.textContent).join(" | "));
    check("sellers: the shared list has its Russian name, its value is unchanged", /Общий список \(бутик\)/.test(ruAll) && !/Shared/.test(ruAll) && await page.evaluate(() => S.sale.seller === "Shared (store)" && document.querySelector("#seller").value === "Shared (store)"), ruAll);
    await toPay(page, { seller: null });
    const ps = await page.$$eval(".ps-line", (ns) => ns.map((n) => (n.querySelector(".ps-seller") || {}).textContent || "").join("|"));
    check("sellers: the payment says it beside the one piece that differs", ps === "|Продавец: Zz Rep B.|" && /Общий список \(бутик\)/.test(await page.textContent(".pay-side")) && !/Shared/.test(await page.textContent("#screen-pay")), ps);
    check("sellers: no script errors", !errors.length, errors.join());
    await ctx.close();
  });
  await run("sale summary", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const sum = async () => norm(await page.$eval("#sale-side", (n) => ["#sum-n", "#sum-list", "#sum-disc", "#total"].map((s) => (n.querySelector(s) || {}).textContent).join(" | ")));
    check("summary: an empty sale has both frames, the client's two buttons and no figures", await page.isVisible("#sale-lines .empty") && await page.isVisible("#find-client") && await page.isVisible("#walk-in") && !(await page.$("#sum-n")));
    await addLine(page, "2000000000031"); await addLine(page, "ZZ.00.20001");
    check("summary: pieces, list price, no discount, total", (await sum()) === "2 | 49 900 000 | 0 | 49 900 000 so'm", await sum());
    check("summary: without a discount no list price on the line", !(await page.isVisible("#lines .line:nth-child(1) .l-list")));
    await page.focus(D1); await page.keyboard.type("5");
    check("summary: follows the typing", (await sum()) === "2 | 49 900 000 | \u22121 575 000 | 48 325 000 so'm", await sum());
    check("summary: the line shows what is paid and the list price struck through", norm(await lineText(page, 1, ".l-net")) === "29 925 000 so'm" && await page.isVisible("#lines .line:nth-child(1) .l-list") &&
      norm(await lineText(page, 1, ".l-price-v")) === "31 500 000" && await page.$eval("#lines .line:nth-child(1) .l-list s", (n) => /line-through/.test(getComputedStyle(n).textDecorationLine)) && !(await page.isVisible("#lines .line:nth-child(2) .l-list")));
    await addLine(page, "ZZ.00.70001");
    check("summary: a piece without a price counts as a piece only", (await sum()) === "3 | 49 900 000 | \u22121 575 000 | 48 325 000 so'm", await sum());
    check("summary: no script errors", !errors.length, errors.join());
    await ctx.close();
  });
};
