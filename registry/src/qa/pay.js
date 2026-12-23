// The payment, the review before Post, and the receipt.
// One of the files qa/test.js runs; alone:  node qa/test.js pay
const { mock, PAGE_URL, check, norm, CF, yes, no, cfInfo, rowsAre, setup, login, addLine, valOf, toPay, addPay,
  postEnabled, toReview, post, waitOutcome, noHScroll, chooseLang, shot, postTap, lastTicket, cloneTicket,
  tid, unknownNow, runCheckUI, openCompare, diffKeys } = require("./lib");

module.exports = async (run, browser) => {
  // ----------------------------------------------------- payment and receipt on the kit
  const geo = (page, sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, b: r.bottom, w: r.width }; });
  // F3: the database keeps a Visa card as method "visa" (pos_post_sale); the till sent "card" + "visa"
  async function postPaid(pays, opts = {}) {
    const s = await setup(browser, opts.vp || { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(s.page, "commit-abort");
    await addLine(s.page, "2000000000031");
    await toPay(s.page);
    for (const [k, amt] of pays) await addPay(s.page, k, amt);
    await toReview(s.page);
    await s.page.click("#post");
    await unknownNow(s.page);
    return Object.assign(s, { tap, sent: lastTicket() });
  }
  await run("cash notice", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    await toPay(page);
    await addPay(page, "cash", "170 000 000");
    check("cash notice: not at exactly 170 000 000", !(await page.isVisible(".cash-notice")));
    await page.fill(".pay-row:nth-child(1) input.amt", "170 000 001");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("cash notice: shown above 170 000 000", await page.isVisible(".cash-notice"));
    const n = norm(await page.textContent(".cash-notice").catch(() => ""));
    check("cash notice: says it should go by card", /card/i.test(n), n);
    await addPay(page, "humo", "106 499 999");
    check("cash notice: Post still enabled when balanced", await postEnabled(page));
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("cash notice: posts", /T-000001/.test(await page.textContent("#screen-receipt")));
    check("cash notice: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------- amounts and discounts
  await run("amount input", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    // the price is no longer typed (wave 4.2a): the amounts that are typed (payments, Set total) read the same way
    const inv = (sel) => page.$eval(sel, (n) => n.getAttribute("aria-invalid") === "true");
    const read = (s) => page.evaluate((s) => readAmount(s), s);
    for (const [typed, want] of [["31500000.00", 31500000], ["31 500 000,00", 31500000], ["31.500.000", 31500000],
      ["31 500 000", 31500000], ["31\u00a0500\u00a0000", 31500000], ["31500000.5", 31500000]]) {
      const r = await read(typed);
      check(`amount: "${typed}" → ${want}`, r.value === want && !r.invalid, JSON.stringify(r));
    }
    const minus = await read("-5");
    check("amount: a minus sign is refused (invalid, no amount)", minus.invalid && (minus.value === null || minus.value === undefined), JSON.stringify(minus));
    check("amount: the line's price is Inventory's and cannot be typed", !(await page.$("#lines .line:nth-child(1) input.l-price")) &&
      (await page.evaluate(() => S.sale.lines[0].price_uzs)) === 31500000);
    // discount
    const disc = "#lines .line:nth-child(1) input.l-disc";
    const pctIs = () => page.evaluate(() => S.sale.lines[0].discount_pct);
    await page.fill(disc, "12,5");
    check("discount: a comma works as the decimal separator", (await pctIs()) === 12.5 && !(await inv(disc)), String(await pctIs()));
    await page.fill(disc, "2.1234");
    check("discount: four decimals accepted", (await pctIs()) === 2.1234 && !(await inv(disc)), String(await pctIs()));
    for (const bad of ["2.12345", "1.2.3", "-5", "5%x"]) {
      await page.fill(disc, bad);
      check(`discount: "${bad}" is refused (invalid, To pay disabled)`, (await inv(disc)) && (await page.$eval("#to-pay", (b) => b.disabled)) &&
        (await pctIs()) === 2.1234, String(await pctIs()));
    }
    await page.fill(disc, "5");
    check("discount: a good value clears the invalid mark", !(await inv(disc)) && (await pctIs()) === 5 && !(await page.$eval("#to-pay", (b) => b.disabled)));
    // payment amount
    await toPay(page);
    await addPay(page, "cash", "29925000.00");
    check("payment: \"29925000.00\" is 29 925 000, not ×100", norm(await valOf(page, ".pay-row:nth-child(1) input.amt")) === "29 925 000" &&
      (await postEnabled(page)), await valOf(page, ".pay-row:nth-child(1) input.amt"));
    await page.fill(".pay-row:nth-child(1) input.amt", "-29925000");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("payment: a minus sign is refused", (await inv(".pay-row:nth-child(1) input.amt")) && !(await postEnabled(page)));
    check("amount input: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("pay on the kit", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    await toPay(page);
    await addPay(page, "cash", "100 000 000");
    const m = await geo(page, ".pay-main"), sd = await geo(page, ".pay-side");
    check("pay: two columns at 1024 — methods left, summary right", sd.l > m.l + 100 && Math.abs(sd.t - m.t) <= 4, JSON.stringify([m, sd]));
    check("pay: both columns are frames on white, about 60/40", await page.$$eval(".pay-main, .pay-side", (ns) => ns.length === 2 && ns.every((n) => n.matches(".frame") && getComputedStyle(n).backgroundColor === "rgb(255, 255, 255)")) &&
      Math.abs(m.w / (m.w + sd.w) - 0.6) < 0.01, JSON.stringify([m, sd]));
    const side = norm(await page.textContent(".pay-side"));
    check("pay: summary shows To pay, Paid, Left to pay and Review → (Post is on the review)", /To pay/.test(side) && /Paid/.test(side) && /Left to pay/.test(side) && /Review →/.test(side) &&
      !/Post sale/.test(side) && !(await page.$("#post")) && await page.$eval("#to-review", (b) => b.matches(".btn.primary") && !!b.closest(".pay-side")), side);
    check("pay: the summary lists the lines and the To pay amount is a key number",
      (await page.$$(".pay-side .ps-line")).length === 2 && await page.$eval(".pay-side .keynum", (k) => { const n = (t) => Number(t.replace(/\D/g, "")); return n(k.textContent) === [...document.querySelectorAll(".ps-line .money")].reduce((x, m) => x + n(m.textContent), 0) && n(k.textContent) > 0; }));
    check("pay: Back to the sale sits in the summary", /Back to the sale/.test(norm(await page.textContent("#back"))) && await page.$eval("#back", (b) => !!b.closest(".pay-side")));
    await page.click("#add-card");
    check("pay: the Card menu still opens with Uzcard, Humo, Visa", (await page.$$eval("[data-card]", (bs) => bs.map((b) => b.dataset.card))).join() === "uzcard,humo,visa");
    await page.click("#add-card");
    check("pay: cash notice hidden below the limit", !(await page.isVisible(".cash-notice")));
    await page.fill(".pay-row:nth-child(1) input.amt", "170 000 001");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("pay: cash notice is a .notice box and appears above 170 000 000 cash",
      await page.isVisible(".notice.cash-notice") && /card/i.test(await page.textContent(".notice.cash-notice")));
    await page.setViewportSize({ width: 768, height: 1024 });
    const m2 = await geo(page, ".pay-main"), s2 = await geo(page, ".pay-side");
    check("pay: stacks at 768 wide", s2.t >= m2.b - 1 && s2.w > 600, JSON.stringify([m2, s2]));
    check("pay: no sideways scroll at 768", await noHScroll(page));
    check("pay: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("two frames from 900 px", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "31 500 000");
    const sides = async (a, b, name) => {
      for (const [w, two] of [[360, false], [899, false], [900, true], [1850, true]]) for (const lang of ["en", "ru"]) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang);
        await page.waitForSelector(b);
        const l = await geo(page, a), r = await geo(page, b);
        check(`${name} ${w} ${lang}: ${two ? "two frames side by side, about 60/40" : "one column"}, no sideways scroll`, (two ? r.l >= l.l + l.w && Math.abs(r.t - l.t) < 1 && Math.abs(l.w / (l.w + r.w) - 0.6) < 0.01
          : r.t >= l.b && Math.abs(l.w - r.w) < 1) && await noHScroll(page), JSON.stringify([l, r]));
      }
      await page.evaluate(() => { if (LANG !== "en") setLang("en"); });
      await page.waitForSelector(b);
    };
    await sides(".pay-main", ".pay-side", "pay");
    await toReview(page);
    await sides(".rv-main", ".rv-side", "review");
    await page.click("#post"); await page.waitForSelector("#screen-receipt .receipt");
    await sides(".receipt-stage", ".saved-panel", "receipt");
    // on paper the frame round the receipt leaves no trace
    await page.emulateMedia({ media: "print" });
    check("receipt print: no frame, ground or space round the paper", await page.$eval(".receipt-stage", (n) => { const c = getComputedStyle(n), r = n.getBoundingClientRect(), a = n.firstElementChild.getBoundingClientRect();
      return c.borderTopWidth === "0px" && c.borderLeftWidth === "0px" && c.paddingTop === "0px" && c.backgroundColor === "rgba(0, 0, 0, 0)" && Math.abs(r.top - a.top) < 0.1; }));
    check("two frames: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("pay in Russian", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    await toPay(page, { seller: "Zz Rep A." });
    const t = norm(await page.textContent(".pay-side"));
    check("pay (RU): Left to pay, Back to the sale and To pay are translated", /Осталось оплатить/.test(t) && /Вернуться к продаже/.test(t) && !/Left to pay|Back to the sale/.test(t), t);
    await ctx.close();
  });
  for (const mode of ["training", "live"]) {
    await run("receipt on the kit " + mode, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode });
      await addLine(page, "2000000000031");
      await toPay(page);
      await addPay(page, "cash", "31 500 000");
      await post(page);
      await page.waitForSelector("#screen-receipt .receipt");
      const r = await geo(page, "#screen-receipt .receipt"), sv = await geo(page, ".saved-panel");
      check(`receipt ${mode}: preview on the left, Sale saved panel on the right`, sv.l > r.l + r.w - 1 && /Sale saved/.test(await page.textContent(".saved-panel")), JSON.stringify([r, sv]));
      check(`receipt ${mode}: preview sits on a card ground`, await page.$eval(".receipt-stage", (n) => getComputedStyle(n).backgroundColor) === "rgb(238, 241, 247)");
      const sp = norm(await page.textContent(".saved-panel"));
      check(`receipt ${mode}: panel has the ticket, the amount, Print receipt and New sale`, /(T|D)-\d{6}/.test(sp) && /31 500 000/.test(sp) && /Print receipt/.test(sp) && !!(await page.$(".saved-panel #new-sale")), sp);
      check(`receipt ${mode}: "The pieces are now marked as sold." only in Live`,
        mode === "live" ? /marked as sold/.test(sp) : !/marked as sold/.test(sp), sp);
      if (mode === "training") {
        check("receipt training: the note and the TRAINING strip show", /not appear in reports|cleared/i.test(sp) && !!(await page.$(".receipt .rc-train")), sp);
        await page.setViewportSize({ width: 768, height: 1024 });
        const r2 = await geo(page, "#screen-receipt .receipt"), s2 = await geo(page, ".saved-panel");
        check("receipt: stacks under 900 px", s2.t >= r2.b - 1, JSON.stringify([r2, s2]));
        check("receipt: no sideways scroll at 768", await noHScroll(page));
        await page.setViewportSize({ width: 1024, height: 768 });
        await page.emulateMedia({ media: "print" });
        check("receipt print: the side panel and the page chrome do not print, the receipt does",
          !(await page.isVisible(".saved-panel")) && !(await page.isVisible(".top")) && await page.isVisible("#screen-receipt .receipt"));
        await page.emulateMedia({ media: "screen" });
      } else {
        check("receipt: Live shows no TRAINING strip and no empty gap", !(await page.$(".receipt .rc-train")) && !/training/i.test(sp) &&
          await page.$eval(".receipt .rc-body", (b) => { const f = [...b.children].find((c) => c.offsetHeight > 0); return !!f && f.getBoundingClientRect().top - b.getBoundingClientRect().top <= 24; }));
      }
      check(`receipt ${mode}: the date on the receipt is dd.mm.yyyy hh:mm`, /\d\d\.\d\d\.\d{4} \d\d:\d\d/.test(await page.textContent(".receipt .rc-ticket")));
      check(`receipt ${mode}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("receipt reload", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    await toPay(page);
    const due = norm(await page.textContent("#total")).replace(/\s*so'm$/, "");
    await addPay(page, "cash", due);
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const tk = mock.state.tickets[mock.state.tickets.length - 1];
    tk.lines.forEach((l) => { l.net = String(l.net); });          // numerics arrive as strings from the API
    await page.reload();
    await page.waitForSelector("#screen-receipt .saved-panel");
    const sp = norm(await page.textContent(".saved-panel"));
    check("receipt reload: the amount is the grouped total even when net arrives as a string", sp.includes("· " + due + " so'm"), sp + " | due " + due);
    check("receipt reload: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* ============================================== receipt language (16 Nov) */
  await run("receipt language", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await chooseLang(page, "ru");                     // the screen in Russian
    await addLine(page, "2000000000031");
    await toPay(page);
    const due = norm(await page.textContent("#total")).replace(/\s*сум$/, "");
    await addPay(page, "cash", due);
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt .rc-ticket");
    const last = () => mock.state.calls.filter((c) => c.action === "ticket").pop();
    check("receipt language: follows the screen — asks for Russian", last() && last().lang === "ru", JSON.stringify(last()));
    const ru = norm(await page.textContent("#screen-receipt .receipt"));
    check("receipt language: the Russian receipt reads Чек / Продавец / Итого / Наличные", /Чек /.test(ru) && /Продавец: /.test(ru) && /Итого/.test(ru) && /Наличные/.test(ru), ru);
    check("receipt language: Russian lines keep their layout (ticket, detail, total rows)", await page.evaluate(() =>
      !!document.querySelector(".receipt .rc-ticket") && !!document.querySelector(".receipt .rc-detail") && !!document.querySelector(".receipt .rc-total")
      && !!document.querySelector(".receipt .rc-train")));
    check("receipt language: the switch shows RU pressed", await page.evaluate(() => {
      const b = document.querySelector("#rc-lang button[aria-pressed=true]"); return !!b && b.textContent.trim() === "RU"; }));
    await page.click("#rc-lang button[lang=en]");
    await page.waitForFunction(() => /Ticket /.test(document.querySelector("#screen-receipt .receipt") ? document.querySelector("#screen-receipt .receipt").textContent : ""));
    const en = norm(await page.textContent("#screen-receipt .receipt"));
    check("receipt language: EN on the switch prints English, the screen stays Russian",
      /Ticket /.test(en) && /Total/.test(en) && last().lang !== "ru" && (await page.textContent(".saved-panel h1")).trim() === "Продажа проведена", en);
    // the ticket page offers the same switch for a reprint, starting from the screen language
    const id = mock.state.tickets[mock.state.tickets.length - 1].ticket.ticket_id;
    await page.goto(PAGE_URL + "#/ticket/" + id);
    await page.waitForSelector("#show-receipt");
    await page.click("#show-receipt");
    await page.waitForSelector(".tk-receipt .rc-ticket");
    check("receipt language: a reprint starts in the screen language (RU)", /Чек /.test(await page.textContent(".tk-receipt")) && !!(await page.$(".tk-receipt #rc-lang")));
    await page.click(".tk-receipt #rc-lang button[lang=en]");
    await page.waitForFunction(() => /Ticket /.test(document.querySelector(".tk-receipt").textContent));
    check("receipt language: the reprint switches to English", /Ticket /.test(await page.textContent(".tk-receipt")));
    check("receipt language: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // F8: the Overpaid line is plain slate text; no rights → kit .notice
  await run("overpaid and notice", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "99 000 000");
    const o = await page.$eval(".ps-ok.short", (n) => { const c = getComputedStyle(n); return { c: c.color, w: c.fontWeight }; });
    check("pay: Overpaid by … is plain slate text", o.c === "rgb(91, 100, 120)" && Number(o.w) === 400, JSON.stringify(o));
    await ctx.close();
    const b = await setup(browser, { width: 1024, height: 768 }, { login: false, hash: "#/sale" });
    await login(b.page, "look");
    await b.page.waitForSelector("#main .notice");
    check("sale: no right to sell → a kit .notice, not .notice-box", !(await b.page.$(".notice-box")) && /cannot make sales/.test(await b.page.textContent("#main .notice")));
    await b.ctx.close();
  });

  await run("colibri receipt number", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    // Admin: the switch, till numbers by default
    await page.click('a[href="#/admin"]'); await page.waitForSelector("#screen-admin");
    check("main numbers: Admin shows the switch, on Till by default", (await page.getAttribute("#main-till", "aria-pressed")) === "true" && (await page.getAttribute("#main-colibri", "aria-pressed")) === "false");
    await page.click("#mode-live"); await yes(page);
    await page.waitForFunction(() => S.mode === "live");
    // till numbers main: the field is optional and kept beside the till number
    await page.click('a[href="#/sale"]');
    await addLine(page, "2000000000031");
    await toPay(page);
    check("pay: the Colibri receipt field is there, marked optional", /Colibri receipt no\. \(optional\)/.test(await page.textContent(".pay-refs")) && !!(await page.$("#colibri-no")));
    await addPay(page, "cash", "31 500 000");
    check("pay: with till numbers main the sale can be posted without it", await postEnabled(page));
    await page.fill("#colibri-no", " c-200001 ");
    mock.state.calls.length = 0;
    await post(page); await page.waitForSelector("#new-sale");
    const sent = mock.state.calls.find((c) => c.action === "post_once");
    check("pay: the number is sent trimmed", !!sent && sent.sale.colibri_no === "c-200001", JSON.stringify(sent && sent.sale.colibri_no));
    check("receipt: under till numbers the till number is shown", /D-000003/.test(await page.textContent("#screen-receipt")), norm(await page.textContent("#screen-receipt")).slice(0, 160));
    // the list: both numbers, the flag from the Colibri export, found by either number
    await page.click('a[href="#/tickets"]'); await page.waitForSelector("#tk-list");
    const rowOf = async (no) => norm(await page.$$eval("#tk-list tbody tr", (rs, no) => (rs.find((r) => r.querySelector(".tk-no").textContent === no) || { textContent: "" }).textContent, no));
    check("tickets: a till sale shows its Colibri number beside its own", /Colibri c-200001/.test(await rowOf("D-000003")), await rowOf("D-000003"));
    check("tickets: a sale the Colibri export disagreed with is flagged", /Differs from Colibri/.test(await rowOf("D-000002")), await rowOf("D-000002"));
    await page.fill("#tk-q", "C-200001"); await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#tk-list tbody tr").length === 1);
    check("tickets: found by the Colibri number", /D-000003/.test(await page.textContent("#tk-list tbody")));
    await page.fill("#tk-q", "D-000002"); await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => /D-000002/.test(document.querySelector("#tk-list tbody").textContent));
    await page.click("#tk-list .tk-no"); await page.waitForSelector(".tk-meta");
    const meta = norm(await page.textContent(".tk-meta"));
    check("ticket: both numbers and what the Colibri export said", /Till ticket no\.\s*D-000002/.test(meta) && /Colibri receipt no\.\s*C-104240/.test(meta)
      && /Differs from Colibri: total: till 13 500 000, Colibri 13 600 000/.test(meta), meta);
    check("ticket: a sum of that note never breaks over two lines", /till 13\u00a0500\u00a0000, Colibri 13\u00a0600\u00a0000/.test(await page.textContent(".tk-meta")));
    const said = await page.evaluate(() => { const en = LANG; LANG = "ru"; const out = [colibriNote("pieces: till A 1, B 2, Colibri none; total: till 13 500 000, Colibri 0"), colibriNote("another note")]; LANG = en; return out; });
    check("ticket: that note in Russian; an unknown one as written", norm(said[0]) === "изделия: касса A 1, B 2, Colibri нет; сумма: касса 13 500 000, Colibri 0" && said[1] === "another note", said.join(" | "));
    // Colibri numbers main
    await page.click('a[href="#/admin"]'); await page.waitForSelector("#screen-admin");
    await page.click("#main-colibri");
    check("main numbers: switching asks first", /Make Colibri numbers the main ones\?/.test(await page.textContent(CF)));
    const mi = await cfInfo(page);
    check("main numbers: the kit's confirm, Use Colibri numbers on a primary button, Cancel focused", mi.title === "Make Colibri numbers the main ones?" && mi.ok === "Use Colibri numbers" &&
      mi.primary && !mi.danger && mi.focus && mi.text.includes("From now on a sale cannot be posted without its Colibri receipt number"), JSON.stringify(mi));
    check("main numbers: the list of changes, Till → Colibri", rowsAre(mi, [["Main ticket numbers", "Till", "Colibri"]]), JSON.stringify(mi.rows));
    mock.state.calls.length = 0;
    await no(page);
    check("main numbers: Cancel sends nothing and keeps the till's numbers", !mock.state.calls.some((c) => c.action === "set_main_no") && (await page.getAttribute("#main-till", "aria-pressed")) === "true");
    await page.click("#main-colibri");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#main-colibri").getAttribute("aria-pressed") === "true");
    check("main numbers: the note says a sale needs the number", /cannot be posted without its Colibri receipt number/.test(await page.textContent("#main-no-note")));
    await page.click('a[href="#/sale"]');
    await addLine(page, "ZZ.00.20001");
    await toPay(page);
    await addPay(page, "cash", "18 400 000");
    check("pay: with Colibri numbers main the sale waits for the number", !(await postEnabled(page)) && /Type the Colibri receipt number/.test(await page.textContent("#why"))
      && !/optional/.test(await page.textContent('label[for="colibri-no"]')), await page.textContent("#why"));
    await page.fill("#colibri-no", "C-200001");
    check("pay: typing it frees Post", await postEnabled(page));
    await post(page);
    await waitOutcome(page, /already on sale D-000003/);
    check("pay: a number already on another sale is refused, saying which", !!(await page.$("#screen-review")));
    await page.click("#back-pay"); await page.waitForSelector("#screen-pay");
    await page.fill("#colibri-no", "C-200002");
    await post(page); await page.waitForSelector("#new-sale");
    const rc = norm(await page.textContent("#screen-receipt"));
    check("receipt: under Colibri numbers the Colibri number is shown and printed", /Ticket C-200002/.test(rc) && !/Ticket D-0000/.test(rc), rc.slice(0, 200));
    await page.click('a[href="#/tickets"]'); await page.waitForSelector("#tk-q");
    await page.fill("#tk-q", ""); await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#tk-list tbody tr").length > 2);
    check("tickets: that sale goes by its Colibri number, the till number beside it", /Till D-000004/.test(await rowOf("C-200002")), await rowOf("C-200002"));
    check("tickets: an earlier sale keeps the number it was posted under", /Colibri c-200001/.test(await rowOf("D-000003")));
    await shot(page, "colibri-tickets");
    check("colibri receipt number: no script errors", errors.length === 0, errors.join());
    await ctx.close();
  });
  await run("u1 Visa alone", async () => {
    const { ctx, page, errors, sent } = await postPaid([["visa", "31 500 000"]]);
    check("u1 Visa: the stand-in keeps a Visa card as the database does (method visa)", sent.payments.length === 1 && sent.payments[0].method === "visa" && sent.payments[0].card_type === "visa", JSON.stringify(sent.payments));
    const band = await runCheckUI(page);
    check("u1 Visa: a real Visa sale agrees", /One ticket agrees with this sale: D-000003\./.test(band), band);
    await openCompare(page, sent.ticket.ticket_id);
    const pr = await page.$$eval('#oc-compare tr[data-key="payments"] td', (ts) => ts.map((t) => t.textContent));
    check("u1 Visa: Compare shows Card · Visa on both sides, no difference", (await diffKeys(page)) === "" && pr[0] === pr[1] && /^Card · Visa 31 500 000$/.test(norm(pr[0])), JSON.stringify(pr));
    const line = norm(await page.textContent('#oc-compare tr[data-key="line"]'));
    check("u1 compare (screenshot b): no discount, no −0% in the line", !/0%/.test(line) && !/−/.test(line), line);
    check("u1 compare (screenshot a): the ticket has Back to the sale while a sale is checked", !!(await page.$("#tk-back-sale")));
    await page.click("#tk-back-sale");
    await page.waitForSelector("#screen-review #frozen-sale");
    check("u1 compare (screenshot a): Back to the sale returns to the frozen review", /#\/review$/.test(page.url()) && !!(await page.$("#oc-match")));
    check("u1 Visa: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const order of [["cash", "visa"], ["visa", "cash"]]) {
    await run("u1 split " + order.join(" + "), async () => {
      const amts = { cash: "20 000 000", visa: "11 500 000" };
      const { ctx, page, errors, sent } = await postPaid(order.map((k) => [k, amts[k]]));
      let band = await runCheckUI(page);
      check(`u1 split ${order.join(" + ")}: agrees as stored`, /One ticket agrees with this sale: D-000003\./.test(band), band);
      sent.payments.reverse();                     // the database's order need not be the till's
      await page.click("#oc-back");
      await page.waitForSelector("#post-outcome.unknown");
      band = await runCheckUI(page);
      check(`u1 split ${order.join(" + ")}: agrees in the other order too`, /One ticket agrees with this sale: D-000003\./.test(band), band);
      check(`u1 split ${order.join(" + ")}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  await run("u1 another card type", async () => {
    const { ctx, page, errors, sent } = await postPaid([["visa", "31 500 000"]]);
    const humo = cloneTicket(sent, { ticket_id: tid(81), ticket_no: "D-000081", display_no: "D-000081" });
    humo.payments = [{ payment_id: 902, method: "card", amount: 31500000, raw: "card", card_type: "humo" }];
    sent.payments = [{ payment_id: 903, method: "card", amount: 31500000, raw: "card", card_type: "uzcard" }];
    const band = await runCheckUI(page);
    check("u1 card type: a Humo or an Uzcard ticket does not agree with a Visa sale", /No ticket agrees with this sale\./.test(band), band);
    await openCompare(page, tid(81));
    check("u1 card type: Compare marks only the payments", (await diffKeys(page)) === "payments", await diffKeys(page));
    check("u1 card type: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
