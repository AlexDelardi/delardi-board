// The posting outcome: refused, unknown, the check against Tickets, the hand-off, and what is kept across a lock (group names begin with u1).
// One of the files qa/test.js runs; alone:  node qa/test.js outcome
// Step A, for a sale without a posting reference: all of it against the service of before (qa/attempt.js: with one).
const lib = require("./lib");
const { fs, path, mock, ROOT, PAGE_URL, API, check, norm, fmtN, CF, yes, no, cfInfo, setup, login, handedOver,
  addLine, toPay, addPay, toReview, post, outcomeText, waitOutcome, noHScroll, smallButtons, shot, CORS,
  postTap, lastTicket, cloneTicket, tid, unknownNow, checkDone, bandText, readyToPost, runCheckUI, openCompare,
  diffKeys } = Object.assign({}, lib, { setup: (b, vp, o) => lib.setup(b, vp, Object.assign({ service: "before" }, o)) });

module.exports = async (run, browser) => {
  // One action of the API answered by `answer(body)` (null: as usual).
  async function tapAction(page, action, answer) {
    await page.route(API, async (r) => {
      let b = {};
      try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* ignore */ }
      const a = b.action === action ? answer(b) : null;
      if (!a) return r.fallback();
      return r.fulfill({ status: a.status, contentType: "application/json", headers: CORS, body: a.body });
    });
  }
  const UNKNOWN_EN = "Sale status unknown. Do not post it again until Tickets has been checked.";
  const UNKNOWN_RU = "Статус продажи неизвестен. Не проводите продажу повторно, пока не проверите Чеки.";
  // the plain post has reached the wire: before it the till asked the service of before with a reference, and was refused
  const onTheWire = async (tap, n = 1) => { for (let i = 0; tap.n < n && i < 200; i++) await new Promise((ok) => setTimeout(ok, 20)); };
  const attemptIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_post_attempt") || "null"));
  const casesIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_open_cases") || "null"));
  const posts = () => mock.state.calls.filter((c) => c.action === "post").length; // what reached the stand-in
  const ids = (page, sel) => page.$$eval(sel, (ns) => ns.map((n) => n.id).join());
  async function yesClock(page) { await page.waitForSelector(CF + " [data-kit-ok]"); await page.clock.fastForward(400); await page.click(CF + " [data-kit-ok]"); }
  // Live, posted by the stand-in and the answer lost: status unknown, with one ticket that agrees.
  async function lostAfterPosting(opts = {}) {
    const s = await setup(browser, opts.vp || { width: 1024, height: 768 }, Object.assign({ mode: "live" }, opts));
    const tap = await postTap(s.page, opts.how || "commit-abort");
    if (opts.before) await opts.before(s.page);
    await readyToPost(s.page);
    await s.page.click("#post");
    await unknownNow(s.page);
    return Object.assign(s, { tap, sent: lastTicket() });
  }
  // U1-1 review P2-3: in Live, the hand-off is offered only once a check of this attempt has finished
  async function checkThenBack(page) {
    await runCheckUI(page);
    await page.click("#oc-back");
    await page.waitForSelector("#screen-review #post-outcome.unknown");
  }
  const unloadAsks = (page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  const ODD = [
    ["an unreadable 200", { status: 200, body: "<html>proxy</html>" }, /The answer could not be read\./],
    ["a 200 without a ticket id", { status: 200, body: "{}" }, /The answer could not be read\./],
    ["a 200 with a malformed id", { status: 200, body: JSON.stringify({ ticket_id: "T-000001", mode: "training", total: 31500000 }) }, /did not match this sale/],
    ["a 200 with another total", { status: 200, body: JSON.stringify({ ticket_id: tid(99), mode: "training", total: 1 }) }, /did not match this sale/],
    ["a 200 in the other mode", { status: 200, body: JSON.stringify({ ticket_id: tid(99), mode: "live", total: 31500000 }) }, /did not match this sale/],
    ["a 408", { status: 408, body: "" }, /took too long to answer \(408\)/],
    ["a 500", { status: 500, body: JSON.stringify({ error: "Something went wrong on the server." }) }, /answered with an error \(500\)/],
    ["a 502 page", { status: 502, body: "Bad gateway" }, /answered with an error \(502\)/],
    ["a 409 the till does not know", { status: 409, body: JSON.stringify({ error: "deadlock detected" }) }, /did not recognise the answer \(409\)/],
    ["a cut connection", "abort", /connection was lost/],
    ["posted, then the answer lost", "commit-abort", /connection was lost/],
  ];
  // F3: every sentence the server can refuse with has a Russian one. The list is read from the sources themselves: what
  // sales-api answers with (api/index.ts), what the pos_* functions, crm_client_add and the two they call raise
  // (db/functions), and the patterns of POST_REFUSALS, so a refusal added there without its Russian fails here.
  const REPO = path.join(__dirname, "..", "..", "..");
  const SAMPLE = { serial: "ZZ.00.30001", v_held: "7", v_cno: "104233", v_other: "D-000002", v_draft: "8", p_draft: "8", v_client: "DLD-9001", v_mode: "live",
    price: "33 000 000", v_paid: "31500000", v_total: "33000000", id: "30000000-0000-4000-8000-000000000001", seller: "Zz Rep B." };
  function knownRefusalSentences() {
    const out = new Map(), missing = [];      // sentence → the values it must keep
    const add = (s, keep) => out.set(s, (keep || []).filter(Boolean));
    const argSample = (a) => /serial/.test(a) ? SAMPLE.serial : /p_label/.test(a) ? SAMPLE.seller : /pos_fmt_uzs/.test(a) ? SAMPLE.price : /v_label/.test(a) ? SAMPLE.seller : /^p_(ticket|line)$/.test(a) ? SAMPLE.id : SAMPLE[a];
    // the literal's % in turn (%% is one %)
    const fill = (lit, args, where) => {
      const keep = []; let i = 0;
      const s = lit.replace(/''/g, "'").replace(/%%|%s?/g, (m) => {
        if (m === "%%") return "%";
        const a = (args[i++] || "").trim(), v = argSample(a);
        if (v === undefined) { missing.push(where + ": " + lit + " [" + a + "]"); return "?"; }
        if (!/^p_(ticket|line)$/.test(a) && a !== "v_mode") keep.push(v);
        return v;
      });
      add(s, keep);
    };
    const dir = path.join(REPO, "db", "functions");
    const files = fs.readdirSync(dir).filter((f) => /^pos_.*\.sql$/.test(f)).concat("crm_client_add.sql", "acc_seller_pick.sql", "ops_apply_ticket_line.sql");
    for (const f of files) {
      const sql = fs.readFileSync(path.join(dir, f), "utf8").replace(/^\s*--.*$/gm, "");
      for (const m of sql.matchAll(/raise exception\s+'((?:[^']|'')*)'\s*(?:,([\s\S]*?))?;/gi)) {
        if (m[1] === "%") continue;                              // passes on a sentence made elsewhere (read there)
        if (/replace\(k, '_', ' '\)/.test(m[2] || "")) { for (const k of ["name", "phone", "gender", "dob", "owner", "how met", "note"]) add(m[1].replace(/''/g, "'").replace("%", k)); continue; }
        fill(m[1], (m[2] || "").split(/,(?![^(]*\))/), f);
      }
      for (const m of sql.matchAll(/crm_fail\('((?:[^']|'')*)'\s*(\|\|)?/g)) if (!m[2]) add(m[1].replace(/''/g, "'"));
      for (const m of sql.matchAll(/acc_seller_pick\([^,()]+,\s*(?:format\()?'((?:[^']|'')*)'(?:,\s*([\w.()]+?)\))?\)/g)) fill(m[1], [m[2] || ""], f);
    }
    const dups = "DLD-9001, PRS-0002";
    add(`Already on file: ${dups}. Open that record, or say it is a different person.`, dups.split(", "));
    add(`Already on file: ${dups}. Choose that client for this sale, or say it is a different person.`, dups.split(", "));
    const ts = fs.readFileSync(path.join(__dirname, "..", "api", "index.ts"), "utf8");
    const consts = {};
    for (const m of ts.matchAll(/^const (\w+) = ("(?:[^"\\]|\\.)*"|\d+);/gm)) consts[m[1]] = JSON.parse(m[2]);
    const used = (fns) => [...ts.matchAll(new RegExp(`\\b(?:${fns})\\([^;\\n]*?"([a-z_ ]+)"\\)`, "g"))].map((m) => m[1]);
    const values = { field: { number: used("num"), "true or false": used("bool"), "a date": used("dateOrNull"), "an object": used("obj"), "one of": used("enumOrNull") } };
    const tpl = (s) => {
      if (/\$\{field\}/.test(s)) { const k = Object.keys(values.field).find((k) => s.includes(k)); return values.field[k].map((v) => s.replace("${field}", v).replace(/\$\{allowed[^}]*\}/, "live, training")); }
      if (/\$\{what\}/.test(s)) return used(/reference/.test(s) ? "uuid" : "posInt").map((v) => s.replace("${what}", v));
      if (/\$\{k\.replace/.test(s)) return ["name", "phone", "gender", "dob", "owner", "how met", "note"].map((v) => s.replace(/\$\{k\.replace\("_", " "\)\}/, v));
      return [s.replace(/\$\{(\w+)\}/g, (m, n) => (n in consts ? consts[n] : n === "draftId" ? "8" : n === "action" ? "zz_action" : (missing.push("index.ts: " + s), "?")))];
    };
    for (const m of ts.matchAll(/new HttpErr\(4\d\d, (?:"((?:[^"\\]|\\.)*)"|`([^`]*)`)/g)) tpl(m[1] !== undefined ? m[1] : m[2]).forEach((s) => add(s));
    for (const m of ts.matchAll(/json\(\{ error: "([^"]+)" \}/g)) add(m[1]);
    for (const [k, v] of Object.entries(consts)) if (/^(MSG_|NO_ACCESS|OPEN_FROM_PAGE)/.test(k)) add(v);
    for (const m of ts.match(/const NEED_MESSAGES[\s\S]*?\n\};/)[0].matchAll(/: "([^"]+)"/g)) add(m[1]);
    add("Something went wrong on the server.");
    // in POST_REFUSALS for a service or a database of before, or for this suite's stand-in: no source has them now
    add("Enter your passcode again."); add("payments must be a list."); add("new_client must be text.");
    add("piece ZZ.00.30001 is twice in the sale", ["ZZ.00.30001"]); add("seller Zz Rep B. is not a current sales rep", ["Zz Rep B."]); add("No sales rep with that name.");
    add("discount of ZZ.00.30001 must be between 0 and 99.9999", ["ZZ.00.30001"]); add("price of ZZ.00.30001 must be a whole positive number", ["ZZ.00.30001"]);
    add("unknown payment method cheque"); add("card payments need a card type"); add("a payment must be a whole positive amount");
    // crm-api, for the search and the card of a client
    add("This account does not have access to the CRM."); add("Your account can view client records but not change them."); add("That is not a valid client reference."); add("No record with that reference.");
    return { list: [...out], missing };
  }
  // ------------------------------------------------- 409 and the cash notice
  await run("409", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "31 500 000");
    mock.sellBehind("ZZ.00.30001");
    await post(page);
    await waitOutcome(page, /not in stock/);
    const t = await outcomeText(page);
    check("409 shown: the panel names the piece and says nothing was posted or charged (U1-1: not a toast)",
      /^Not posted\. No payment was recorded\. piece ZZ\.00\.30001 is not in stock Go back to the sale and remove this piece\. Still on the sale: 1 piece\.$/.test(t) && !/not in stock/.test(await page.textContent("#toast")), t);
    check("409 shown: still on the review screen", !!(await page.$("#screen-review")) && /#\/review/.test(page.url()));
    check("409 shown: the sale is kept", (await page.$$("#review-pays li")).length === 1 && (await page.evaluate(() => S.sale.payments.length)) === 1);
    check("409: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 refusal stays", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    mock.sellBehind("ZZ.00.30001");
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    await page.clock.fastForward(11000);
    const t = await outcomeText(page);
    check("u1 refused: the refusal still stands across the top after 10 s, saying nothing was posted or charged",
      /piece ZZ\.00\.30001 is not in stock/.test(t) && /^Not posted\. No payment was recorded\./.test(t) && !!(await page.$("#screen-review > #post-outcome.err-panel[role=alert]:first-child")), t);
    check("u1 refused: not in a toast", !(await page.$eval("#toast", (n) => n.classList.contains("show") && /not in stock/.test(n.textContent))));
    check("u1 refused: the sale is editable again, nothing kept as sent", (await page.evaluate(() => S.sale.lines.length)) === 1 &&
      !!(await page.$("#back")) && !(await page.$("#post")) && !(await page.$("#back-pay")) && (await attemptIn(page)) === null);
    check("u1 refused: one post request", tap.n === 1, String(tap.n));
    check("u1 refused: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // wave 6.4, B3: the refusal across the top. A changed price or a piece no longer in stock leaves only the way back to the
  // sale (posting again would be refused again); every other refusal keeps Post and Change the payment.
  const refuseWith = (page, error) => page.route(API, async (r) => {
    const b = JSON.parse(r.request().postData() || "{}");
    return b.action === "post" ? r.fulfill({ status: 409, contentType: "application/json", headers: CORS, body: JSON.stringify({ error }) }) : r.fallback();
  });
  const waysOn = (page) => page.$$eval("#screen-review .ps-acts .btn", (ns) => ns.map((n) => n.id + (n.matches(".primary") ? "*" : "")).join());
  const inSight = (page, sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(), top = document.querySelector(".kit-top").getBoundingClientRect().bottom;
    return r.height > 0 && r.top >= top - 1 && r.bottom <= innerHeight + 1; });
  for (const lang of ["en", "ru"]) {
    await run("u1 refused price, only back " + lang, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      if (lang === "ru") await page.evaluate(() => setLang("ru"));
      await readyToPost(page);
      mock.repriceBehind("ZZ.00.30001", 33000000);
      await page.click("#post");
      await page.waitForSelector("#post-outcome.refused");
      const L = "u1 refused price (" + lang + "): ", t = await outcomeText(page);
      check(L + "what happened, what did not, why and what stays", lang === "ru"
        ? /^Не проведено\. Оплата не записана\. Цена изделия ZZ\.00\.30001 на Складе — 33 000 000 сум\. .* Осталось в продаже: 1 изделие\.$/.test(t)
        : /^Not posted\. No payment was recorded\. The price of piece ZZ\.00\.30001 is 33 000 000 so'm in Inventory\. .* Still on the sale: 1 piece\.$/.test(t), t);
      check(L + "the only way on is Back to the sale, 52 px", (await waysOn(page)) === "back*" && !(await page.$("#post")) && !(await page.$("#back-pay")) &&
        await page.$eval("#back", (n) => n.getBoundingClientRect().height === 52), await waysOn(page));
      const pair = norm(await page.innerText("#review-lines .rv-off .rv-pair"));
      check(L + "the line shows both prices, the one in Inventory in the muted red", pair === (lang === "ru" ? "В продаже 31 500 000 На Складе 33 000 000" : "In the sale 31 500 000 In Inventory 33 000 000") &&
        await page.$eval("#review-lines .rv-pair .rv-bad", (n) => /33\s000\s000/.test(n.textContent) && getComputedStyle(n).color === "rgb(140, 47, 47)"), pair);
      check(L + "the sum in the sentence does not break over two lines", /33\u00a0000\u00a0000/.test(await page.textContent("#post-outcome .err-t")));
      check(L + "from 900 px no bar at the bottom", !(await page.isVisible(".rv-foot")));
      for (const [w, h] of [[899, 1000], [768, 1024], [390, 844], [360, 568]]) {
        await page.setViewportSize({ width: w, height: h });
        const f = await page.$eval(".rv-foot", (n) => { const r = n.getBoundingClientRect(); return [r.bottom, r.height, innerHeight]; });
        check(L + w + ": the total and Back to the sale stay at the bottom, at most 120 px, once", Math.abs(f[0] - f[2]) < 1 && f[1] <= 120 && !(await page.isVisible("#back")) &&
          await page.isVisible("#back-foot") && /31 500 000/.test(norm(await page.textContent(".rv-foot"))) && await noHScroll(page), JSON.stringify(f));
        await page.evaluate(() => scrollTo(0, 1e6));
        check(L + w + ": the last frame clears the bar", await page.evaluate(() => document.querySelector(".rv-side").getBoundingClientRect().bottom <= document.querySelector(".rv-foot").getBoundingClientRect().top + 0.5));
      }
      await page.click("#back-foot");
      await page.waitForSelector("#screen-sale");
      // the piece taken off and added again has the price it has now: the refusal says nothing about this sale any more
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.click("#lines .line:nth-child(1) .l-x");
      await addLine(page, "2000000000031");
      await page.click("#to-pay");
      await page.waitForSelector("#screen-pay");
      check(L + "after the piece was added again no panel stands over the payment", !(await page.$("#post-outcome")));
      await page.fill(".pay-row input.amt", "33 000 000");
      await page.dispatchEvent(".pay-row input.amt", "change");
      await toReview(page);
      check(L + "and Post is back", !(await page.$("#post-outcome")) && (await waysOn(page)) === "post*,back,back-pay");
      await page.click("#post");
      await page.waitForSelector("#screen-receipt .receipt");
      check(L + "it is posted at the new price; no script errors", lastTicket().lines[0].net === 33000000 && errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  await run("u1 refused, not in stock and others", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await addLine(page, "2000000000048"); await addLine(page, "2000000000031");
    await toPay(page); await addPay(page, "cash", "276 500 000"); await toReview(page);
    mock.sellBehind("ZZ.00.30001");
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    check("u1 not in stock: only Back to the sale; the piece is marked, the other is not", (await waysOn(page)) === "back*" &&
      (await page.$$eval("#review-lines .rv-off", (rs) => rs.map((r) => r.textContent).join())).includes("ZZ.00.30001") && (await page.$$("#review-lines .rv-off")).length === 1 &&
      /Not in stock/.test(await page.textContent("#review-lines .rv-off")) && /Still on the sale: 2 pieces\./.test(await outcomeText(page)), await outcomeText(page));
    await page.click("#back"); await page.waitForSelector("#screen-sale");
    await page.evaluate(() => { const i = S.sale.lines.findIndex((l) => l.serial === "ZZ.00.30001"); document.querySelectorAll("#lines .line .l-x")[i].click(); });
    await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
    await page.fill(".pay-row input.amt", "245 000 000"); await page.dispatchEvent(".pay-row input.amt", "change");
    await toReview(page);
    check("u1 not in stock: without that piece the sale can be posted", !(await page.$("#post-outcome")) && (await waysOn(page)) === "post*,back,back-pay");
    // other refusals can be put right somewhere else: Post stays
    for (const [say, ru] of [["Colibri receipt C-1 is already on sale D-000002", /Чек Colibri C-1/], ["piece ZZ.00.40001 is in suspended sale 7", /отложенной продаже №7/],
      ["Piece ZZ.00.40001 has no price in Inventory. It cannot be sold until it has one.", /нет цены на Складе/]]) {
      await refuseWith(page, say);
      await page.click("#post");
      await page.waitForFunction((s) => S.refusal && S.refusal.text === s && document.querySelector("#post-outcome.refused"), say);
      const en = await outcomeText(page);
      await page.evaluate(() => setLang("ru"));
      const t = await outcomeText(page);
      check(`u1 refused "${say}": Post and Change the payment stay, in both languages`, (await waysOn(page)) === "post*,back,back-pay" && !(await page.$(".rv-foot")) && en.includes(say) &&
        /The sale can be changed and posted again\./.test(en) && ru.test(t) && /Продажу можно изменить и провести снова\./.test(t), t);
      await page.evaluate(() => setLang("en"));
    }
    check("u1 refused, others: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("u1 outcome in sight on a phone", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { mode: "live" });
    const tap = await postTap(page, (b, n) => (n === 1 ? { status: 409, body: JSON.stringify({ error: "Colibri receipt C-1 is already on sale D-000002" }) } : "hold"));
    await readyToPost(page);
    await page.click("#post");                       // Post stands under the whole sale: the page is scrolled down
    await page.waitForSelector("#post-outcome.refused");
    check("u1 phone: the refusal is in sight, under the tabs, and has the keyboard", await inSight(page, "#post-outcome") && await page.evaluate(() => document.activeElement.id === "post-outcome"));
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap, 2);                      // the refused post was the first
    check("u1 phone: so is Sending, with no Post on the screen", await inSight(page, "#post-outcome") && !(await page.$("#post")));
    await tap.release("lost");
    await unknownNow(page);
    check("u1 phone: and Status unknown", await inSight(page, "#post-outcome .err-h") && await inSight(page, "#oc-check"));
    await runCheckUI(page);
    await page.evaluate(() => scrollTo(0, 1e6));
    await page.click("#oc-back");
    await unknownNow(page);
    check("u1 phone: back from Tickets the panel's title is in sight again", await inSight(page, "#post-outcome .err-h"));
    check("u1 phone: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const lang of ["en", "ru"]) {
    await run("u1 unknown at every width " + lang, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      await postTap(page, "abort");
      if (lang === "ru") await page.evaluate(() => setLang("ru"));
      await readyToPost(page);
      await page.click("#post");
      await unknownNow(page);
      check(`u1 unknown (${lang}): Check Tickets is the main button, 52 px`, await page.$eval("#oc-check", (n) => n.matches(".btn.primary") && n.getBoundingClientRect().height === 52));
      await runCheckUI(page);
      await page.click("#oc-back");
      await unknownNow(page);
      for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [899, 1000], [900, 1000], [1024, 768], [1850, 1000]]) {
        await page.setViewportSize({ width: w, height: h });
        const seen = await page.evaluate(() => [...document.querySelectorAll("#screen-review button, #screen-review a, #screen-review input, #screen-review select")].filter((n) => n.getClientRects().length).map((n) => n.id).join());
        check(`u1 unknown (${lang}) ${w}: after a check that found nothing only Check Tickets and the hand-off; no Post, Suspend or edit`, seen === "oc-check,oc-handoff" && await noHScroll(page) &&
          await page.$eval("#screen-review", (s) => s.firstElementChild.id === "post-outcome" && s.firstElementChild.getBoundingClientRect().width >= s.getBoundingClientRect().width - 1), seen);
      }
      check(`u1 unknown (${lang}): no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("u1 pending at 31 s", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true, mode: "live" });
    let keptAtSend = null;
    const tap = await postTap(page, async () => { keptAtSend = await attemptIn(page); return "hold"; });
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap);
    for (let i = 0; !keptAtSend && i < 200; i++) await new Promise((ok) => setTimeout(ok, 20)); // the stand-in is reading the tab
    const k = keptAtSend || {};
    check("u1 sending: kept in the tab and marked sending before the request went (lines, payments, client, mode, total, account, time)",
      k.state === "sending" && k.mode === "live" && k.total === 31500000 && k.sale.lines.length === 1 && k.sale.lines[0].serial === "ZZ.00.30001" &&
      k.sale.payments.length === 1 && k.sale.walk_in === true && k.sale.seller === "Zz Rep A." && k.account === "Till Manager" && !!k.at && k.draft_id === null, JSON.stringify(k).slice(0, 300));
    await page.evaluate(() => postSale());
    check("u1 sending: no Post button, and another tap sends nothing", !(await page.$("#post")) && tap.n === 1, String(tap.n));
    check("u1 sending: closing or reloading the tab asks first (P2-4)", (await unloadAsks(page)) === true);
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForFunction(() => location.hash === "#/review" && !!document.querySelector("#post-outcome"));
    await page.evaluate(() => { location.hash = "#/pay"; });
    await page.waitForFunction(() => location.hash === "#/review" && !!document.querySelector("#post-outcome"));
    check("u1 sending: the sale cannot be edited, suspended or replaced: New sale and Payment lead back to it",
      !(await page.$("#q")) && !(await page.$("#suspend")) && !(await page.$("#back")) && !(await page.$("#back-pay")) && (await page.evaluate(() => S.sale.lines.length)) === 0);
    await page.clock.fastForward(31000);
    await unknownNow(page);
    const t = await outcomeText(page);
    check("u1 31 s: status unknown, in the approved words, saying why", t.includes(UNKNOWN_EN) && /No answer came within 30 seconds\./.test(t), t);
    check("u1 31 s: kept as unknown in the tab", (await attemptIn(page)).state === "unknown");
    check("u1 31 s: the approved sentence once, no second Status unknown label (P3-13)",
      !(await page.$("#post-outcome.unknown > .lbl")) && t.split("Sale status unknown").length === 2 && !/Status unknown/.test(t.replace("Sale status unknown", "")), t);
    check("u1 31 s: status unknown: closing or reloading the tab asks first (P2-4)", (await unloadAsks(page)) === true);
    check("u1 31 s: no hand-off before a check of this attempt has finished (P2-3)", !(await page.$("#oc-handoff")));
    await page.click("#oc-check");
    await page.waitForSelector("#screen-tickets #check-band");
    const f = await page.evaluate(() => S.tk.f);
    check("u1 check: the list opens with fresh filters: the attempt's day to today, posted, this till",
      f.from === mock.tkDate(0) && f.to === mock.tkDate(-1) && f.status === "posted" && f.source === "delardi" && f.q === "" && f.seller === "", JSON.stringify(f));
    const band = await bandText(page);
    check("u1 check: a band names the pieces and the total being checked", /ZZ\.00\.30001/.test(band) && /31 500 000/.test(band), band);
    await checkDone(page);
    check("u1 check: nothing found: no ticket agrees, and the sale stays unresolved", /No ticket agrees with this sale\./.test(await bandText(page)) && (await attemptIn(page)).state === "unknown", await bandText(page));
    await page.click("#oc-back");
    await page.waitForSelector("#screen-review #post-outcome.unknown");
    check("u1 check: Back returns to the frozen review, no Post, no This is the sale", !!(await page.$("#frozen-sale")) && !(await page.$("#post")) && !(await page.$("#oc-match")));
    await tap.release("answer");         // the first attempt commits now; its answer comes back late, in the same session
    await page.waitForSelector("#screen-receipt");
    check("u1 late answer: a verified ticket clears the sale and shows its receipt", /D-000003/.test(await page.textContent("#screen-receipt")) && (await attemptIn(page)) === null);
    check("u1 31 s: one post request only", tap.n === 1 && posts() === 1, tap.n + "/" + posts());
    check("u1 31 s: once posted, nothing asks on unload", (await unloadAsks(page)) === false);
    check("u1 31 s: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 reload while sending", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap);
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    await page.waitForSelector("#screen-review #post-outcome.unknown");
    const t = await outcomeText(page);
    check("u1 reload: a sale still sending comes back as status unknown", t.includes(UNKNOWN_EN) && /reloaded or locked/.test(t), t);
    check("u1 reload: the frozen sale is shown, with no Post", /ZZ\.00\.30001/.test(await page.textContent("#frozen-sale")) && !(await page.$("#post")));
    await page.dblclick("#post-outcome .err-t");
    await tap.release("answer");          // the first attempt commits after the reload: its answer has nowhere to go
    await page.waitForTimeout(300);
    check("u1 reload: the late answer changes nothing on the reloaded page", !!(await page.$("#post-outcome.unknown")) && !(await page.$("#screen-receipt")));
    const band = await runCheckUI(page);
    check("u1 reload: the till's own search finds the one ticket that agrees", /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.click("#oc-back");
    await page.waitForSelector("#oc-match");
    check("u1 hand-off (UX-03 F6): after one verified match the button reads Hand off unresolved sale, not Not found in Tickets",
      norm(await page.textContent("#oc-handoff")) === "Hand off unresolved sale", await page.textContent("#oc-handoff"));
    await page.click("#oc-handoff");
    const hcf = await cfInfo(page);
    check("u1 hand-off (UX-03 F6): its confirm says one ticket agrees", hcf.title === "Hand off this unresolved sale?" && /One ticket agrees with this sale: D-000003\./.test(hcf.text), JSON.stringify(hcf));
    check("u1 hand-off: the ticket number in its confirm keeps to one line",
      await page.evaluate(() => [...document.querySelectorAll(".kit-confirm .oc-no")].some((n) => n.textContent === "D-000003" && getComputedStyle(n).whiteSpace === "nowrap")));
    await no(page);
    await page.click("#oc-match");
    const cf = await cfInfo(page);
    check("u1 match: the confirm names the ticket, the pieces and the total", /D-000003/.test(cf.title) && /ZZ\.00\.30001/.test(cf.text) && /31 500 000/.test(cf.text), JSON.stringify(cf));
    const before = mock.state.calls.length;
    await yes(page);
    await page.waitForSelector("#screen-receipt");
    check("u1 match: Yes reads that ticket once more, then clears the sale and shows its receipt",
      mock.state.calls.slice(before).some((c) => c.action === "ticket" && c.ticket_id === lastTicket().ticket.ticket_id) &&
      /D-000003/.test(await page.textContent("#screen-receipt")) && (await attemptIn(page)) === null);
    check("u1 reload: one post request in all, also after the reload", tap.n === 1 && posts() === 1, tap.n + "/" + posts());
    await page.click("#new-sale");
    await page.waitForSelector("#screen-sale #q");
    check("u1 match: the till is free for a new sale", (await page.$$("#lines .line")).length === 0);
    check("u1 reload: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const [name, how, re] of ODD) {
    await run("u1 " + name, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      const tap = await postTap(page, how);
      await readyToPost(page);
      await page.click("#post");
      await unknownNow(page);
      const t = await outcomeText(page);
      check(`u1 ${name}: status unknown, saying why`, t.includes(UNKNOWN_EN) && re.test(t), t);
      check(`u1 ${name}: no receipt, no Post, the sale frozen in the tab`, !(await page.$("#screen-receipt")) && !(await page.$("#post")) && (await attemptIn(page)).state === "unknown");
      await page.evaluate(() => postSale());
      check(`u1 ${name}: nothing can send it again`, tap.n === 1, String(tap.n));
      check(`u1 ${name}: no toast`, !(await page.$eval("#toast", (n) => n.classList.contains("show"))));
      check(`u1 ${name}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("u1 401", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    mock.state.sessions.clear();
    await page.click("#post");
    await handedOver(page);
    check("u1 401: refused (the session): the page locks, nothing is kept as sent", (await attemptIn(page)) === null && tap.n === 1 && mock.state.tickets.length === 5);
    await login(page, "demo");
    await page.waitForSelector("#screen-review #post");
    check("u1 401: after signing in the sale is back and can be posted", (await page.evaluate(() => S.sale.lines.length)) === 1 && !(await page.$("#post-outcome.unknown")));
    check("u1 401: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 receipt load failure", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    let fails = 1;
    await tapAction(page, "ticket", () => (fails-- > 0 ? { status: 503, body: "{}" } : null));
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#receipt-again");
    const t = norm(await page.textContent("#screen-receipt"));
    check("u1 receipt: posted, the receipt did not load: still Posted, with Load the receipt again", /Sale saved/.test(t) && /Could not load the receipt/.test(t) && /T-000001/.test(t), t);
    await page.click("#receipt-again");
    await page.waitForSelector("#screen-receipt .rc-body .rc-ticket");
    check("u1 receipt: it loads the second time, and nothing was sent again", tap.n === 1 && posts() === 1);
    check("u1 receipt: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 double tap", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    await page.dblclick("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    await page.waitForTimeout(200);
    check("u1 double tap: one post request", tap.n === 1 && posts() === 1, tap.n + "/" + posts());
    check("u1 outcome.js: no generic globals btn and stamp (P3-12)", await page.evaluate(() => typeof btn === "undefined" && typeof stamp === "undefined" && typeof ocBtn === "function" && typeof ocStamp === "function"));
    check("u1 double tap: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 storage not available", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    await page.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_post_attempt") throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    check("u1 storage: the tab cannot keep the copy: it says so, and nothing is sent",
      /could not keep a copy of the sale, so it was not sent/.test(await outcomeText(page)) && tap.n === 0 && posts() === 0, await outcomeText(page));
    check("u1 storage: the sale is still on screen", (await page.evaluate(() => S.sale.lines.length)) === 1 && !!(await page.$("#post")));
    check("u1 storage: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 frozen", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    await page.click("a.kit-tab[href='#/tickets']");
    const cf = await cfInfo(page);
    check("u1 frozen: leaving the review asks first", cf.title === "Leave the review?", cf.title);
    await no(page);
    check("u1 frozen: Stay keeps the review", /#\/review$/.test(page.url()) && !!(await page.$("#post-outcome.unknown")));
    await page.click("a.kit-tab[href='#/sale']");
    await page.waitForTimeout(300);
    check("u1 frozen: New sale leads back to the same review", /#\/review$/.test(page.url()) && !!(await page.$("#post-outcome.unknown")) && !(await page.$("#q")));
    await page.evaluate(() => suspendSale());
    await page.waitForTimeout(100);
    check("u1 frozen: nothing to suspend", !mock.state.calls.some((c) => c.action === "suspend"));
    await page.evaluate(() => resumeDraft({ draft_id: 99, mode: S.mode, lines: [], payments: [] }, false));
    await page.waitForTimeout(100);
    check("u1 frozen: nothing can be resumed over it", (await page.evaluate(() => S.sale.lines.length + "/" + S.sale.draft_id)) === "0/null" &&
      (await attemptIn(page)).state === "unknown" && !!(await page.$("#post-outcome.unknown")));
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 history: a page restored from history (pageshow) keeps the frozen sale", (await attemptIn(page)).state === "unknown" && !(await page.$("#post")) && tap.n === 1);
    check("u1 frozen: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 draft cancelled meanwhile", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "pass");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
    await page.click("#suspended");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 8);
    mock.state.drafts.length = 0;            // cancelled on another iPad
    await toPay(page, { seller: null });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    check("u1 draft: a resumed sale whose suspended sale was cancelled meanwhile is refused, saying so", /suspended sale 8 no longer exists/.test(await outcomeText(page)), await outcomeText(page));
    check("u1 draft: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  for (const kind of ["consumed", "changed"]) {
    await run("u1 draft " + kind, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      await postTap(page, kind === "consumed" ? "commit-abort" : "abort");
      await addLine(page, "2000000000031");
      await page.selectOption("#seller", "Zz Rep A.");
      await page.click("#suspend");
      await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
      await page.click("#suspended");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 8);
      await toPay(page, { seller: null });
      await addPay(page, "cash", "31 500 000");
      await toReview(page);
      await page.click("#post");
      await unknownNow(page);
      check(`u1 draft ${kind}: the box says the suspended sale is kept with this sale`, /Suspended sale #8 is kept with this sale/.test(await outcomeText(page)));
      if (kind === "changed") {
        const d = mock.state.drafts.find((x) => x.draft_id === 8), p = mock.state.pieces.find((x) => x.serial === "ZZ.00.20001");
        d.lines.push({ piece_id: p.piece_id, price_uzs: p.price_uzs, discount_pct: 0, net_uzs: null, seller: null });
      }
      await runCheckUI(page);
      await page.click("#oc-back");
      await page.waitForSelector("#post-outcome.unknown");
      const t = await outcomeText(page);
      check(`u1 draft ${kind}: read afresh, reported, and it proves nothing`, kind === "consumed"
        ? /Suspended sale #8 is no longer on file\. That does not prove this sale was posted\./.test(t)
        : /Suspended sale #8 is on file but differs from this sale\. That does not prove anything about this sale\./.test(t), t);
      check(`u1 draft ${kind}: the draft is never re-created or cancelled`, !mock.state.calls.some((c) => c.action === "suspend" && c.sale && c.sale.draft_id === 8 && c !== mock.state.calls.find((x) => x.action === "suspend")) &&
        !mock.state.calls.some((c) => c.action === "cancel_draft"));
      if (kind === "consumed") check("u1 draft consumed: the ticket that was posted is found", !!(await page.$("#oc-match")));
      else {
        await page.click("#oc-handoff"); await yes(page);
        await page.waitForSelector("#screen-sale #case-band");
        await page.click("#suspended");
        await page.waitForSelector('#drafts .draft[data-draft="8"]');
        check("u1 draft changed: handed off, its suspended sale cannot be resumed or cancelled here",
          !(await page.$('#drafts .draft[data-draft="8"] .draft-resume')) && !(await page.$('#drafts .draft[data-draft="8"] .draft-cancel')) &&
          /Part of a sale with unknown status/.test(await page.textContent('#drafts .draft[data-draft="8"]')));
        check("u1 draft changed: the case keeps the draft id", (await casesIn(page))[0].draft_id === 8);
        await page.click("#drafts-panel-close");
        await page.waitForSelector("#drafts", { state: "detached" });
        const before = mock.state.calls.length;
        await page.click("#case-close");
        await page.waitForSelector("#close-case-ok");
        check("u1 draft changed: Close the case reads the suspended sale afresh first, and says what it found",
          mock.state.calls.slice(before).some((c) => c.action === "drafts") && /Suspended sale #8 is on file but differs/.test(await page.textContent("#close-case")),
          await page.textContent("#close-case"));
        await page.check('#close-case input[value="other"]');
        await page.click("#close-case-ok");
        await page.waitForSelector("#case-band", { state: "hidden" });
        check("u1 draft changed: closing the case never cancels the suspended sale", !mock.state.calls.some((c) => c.action === "cancel_draft") &&
          mock.state.drafts.some((x) => x.draft_id === 8));
      }
      check(`u1 draft ${kind}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("u1 compare: other payments, another operator", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting({ pass: "label" });
    sent.payments = [{ payment_id: 900, method: "card", amount: 31500000, raw: null, card_type: "visa" }];
    const other = cloneTicket(sent, { ticket_id: tid(77), ticket_no: "D-000077", display_no: "D-000077", entered_by: "Zz Rep B." });
    other.payments = [{ payment_id: 901, method: "cash", amount: 31500000, raw: null, card_type: null }];
    const band = await runCheckUI(page);
    check("u1 compare: both tickets with the same total are read in full; neither agrees",
      /2 tickets read since .*; 2 with the same total\./.test(band) && /No ticket agrees with this sale\./.test(band) &&
      mock.state.calls.filter((c) => c.action === "ticket").length >= 2, band);
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    let keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    check("u1 compare: a ticket that differs: the sale is never called posted (VIS-21 F1)", (await page.$eval('#oc-compare tr[data-key="status"]', (r) => [...r.querySelectorAll("td")].map((c) => c.textContent.trim()).join("|"))) === "Status unknown|Posted|" && await page.evaluate(() => { const was = LANG; LANG = "ru"; const t = tr("Status unknown"); LANG = was; return t; }) === "Статус неизвестен");
    check("u1 compare: same pieces, other payments: only the payments are marked", keys === "payments" && /Differs from the sale in 1 point\./.test(await page.textContent("#oc-compare")), keys);
    await page.evaluate((id) => { location.hash = "#/ticket/" + id; }, tid(77));
    await page.waitForFunction(() => /D-000077/.test(document.querySelector("#screen-ticket h1") ? document.querySelector("#screen-ticket h1").textContent : ""));
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    check("u1 compare: another operator with identical amounts: the operator is marked", keys === "operator", keys);
    await page.evaluate(() => go("#/review"));
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 compare: nothing agrees: no This is the sale", !(await page.$("#oc-match")) && (await attemptIn(page)).state === "unknown");
    check("u1 compare: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 compare: sellers, discounts and the client", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting();
    // the same pieces, nets and payments, but another line seller, another discount and a client instead of Walk-in
    const other = cloneTicket(sent, { ticket_id: tid(78), ticket_no: "D-000078", display_no: "D-000078", walk_in: false, client_id: "DLD-9001" });
    other.lines[0].seller = "Zz Rep B."; other.lines[0].discount_pct = 5;
    const band = await runCheckUI(page);
    check("u1 compare: a ticket with another line seller, discount or client does not agree; only the sale itself does",
      /2 with the same total\./.test(band) && /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.evaluate((id) => { location.hash = "#/ticket/" + id; }, tid(78));
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    const keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    check("u1 compare: the line (seller, discount) and the client are marked", keys === "line,client", keys);
    check("u1 compare: sellers, discounts, client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a list page fails", async () => {
    const { ctx, page, errors } = await lostAfterPosting();
    let failList = true;
    await tapAction(page, "tickets", () => (failList ? { status: 503, body: "Service unavailable" } : null));
    let band = await runCheckUI(page);
    check("u1 list fails: the check could not finish, with Retry; the sale stays unresolved",
      /The check could not finish/.test(band) && !!(await page.$("#oc-retry")) && !/agrees/.test(band) && (await attemptIn(page)).state === "unknown", band);
    await page.click("#oc-back");
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 list fails: the box says so too, and offers no This is the sale", /The check could not finish/.test(await outcomeText(page)) && !(await page.$("#oc-match")), await outcomeText(page));
    await page.click("#oc-handoff");
    const hcf = await cfInfo(page);
    check("u1 hand-off (UX-03 F6): after a failed lookup the confirm says the check could not finish",
      hcf.title === "Hand off this unresolved sale?" && /The check could not finish/.test(hcf.text) && norm(await page.textContent("#oc-handoff")) === "Hand off unresolved sale", JSON.stringify(hcf));
    await no(page);
    failList = false;
    await page.click("#oc-retry");
    await page.waitForSelector("#oc-match");
    check("u1 list fails: Retry reads every page again and finds the one that agrees", /One ticket agrees with this sale: D-000003 ?\./.test(await outcomeText(page)), await outcomeText(page));
    check("u1 list fails: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 refused: a missing right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, { status: 403, body: JSON.stringify({ error: "Your account cannot make sales." }) });
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    const t = await outcomeText(page);
    check("u1 refused (403): the panel repeats the refusal and says nothing was posted; the sale is editable again and Post stays",
      /Your account cannot make sales\./.test(t) && /^Not posted\. No payment was recorded\./.test(t) && /The sale can be changed and posted again\./.test(t) && !!(await page.$("#post")) && (await attemptIn(page)) === null && !!(await page.$("#back")) && tap.n === 1, t);
    check("u1 refused (403): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 compare: page two, two agreeing, a list filtered earlier", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting({ before: async (page) => {
      await page.click("a.kit-tab[href='#/tickets']");
      await page.waitForSelector("#tk-q");
      await page.fill("#tk-q", "C-104233"); await page.press("#tk-q", "Enter");
      await page.selectOption("#tk-status", "void");
      await page.click("a.kit-tab[href='#/sale']");
      await page.waitForSelector("#q");
    } });
    // sixty other sales of the day, with other totals, put this one on page two
    for (let i = 0; i < 60; i++) {
      const c = cloneTicket(sent, { ticket_id: tid(500 + i), ticket_no: "D-9000" + String(i).padStart(2, "0"), display_no: "D-9000" + String(i).padStart(2, "0") });
      c.lines[0].net = 1000000 + i; c.payments[0].amount = 1000000 + i;
    }
    let band = await runCheckUI(page);
    const f = await page.evaluate(() => S.tk.f);
    check("u1 filtered earlier: the check starts from fresh filters", f.q === "" && f.status === "posted" && f.source === "delardi" &&
      (await page.$eval("#tk-q", (n) => n.value)) === "" && (await page.$eval("#tk-status", (n) => n.value)) === "posted", JSON.stringify(f));
    check("u1 page two: every page is read and the one that agrees is found there",
      /One ticket agrees with this sale: D-000003\./.test(band) && mock.state.calls.some((c) => c.action === "tickets" && c.filters.page === 2 && c.filters.status === "posted"), band);
    await page.waitForSelector("#tk-list");
    check("u1 page two: the list on screen is page one (the cashier never opened page two)", !/D-000003/.test(await page.textContent("#tk-list")));
    // a second ticket that agrees, on page one
    cloneTicket(sent, { ticket_id: tid(999), ticket_no: "D-999999", display_no: "D-999999" });
    await page.click("#oc-back");
    await page.waitForSelector("#oc-match");
    band = await runCheckUI(page);
    check("u1 two agree: the till cannot tell which, and says so", /2 tickets agree with this sale, so the till cannot tell which one it is\./.test(band), band);
    await page.click("#oc-back");
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 two agree: no This is the sale; still unresolved", !(await page.$("#oc-match")) && (await attemptIn(page)).state === "unknown");
    await page.click("#oc-handoff");
    const hcf = await cfInfo(page);
    check("u1 hand-off (UX-03 F6): with two candidates the confirm says the till cannot tell which",
      hcf.title === "Hand off this unresolved sale?" && /2 tickets agree with this sale, so the till cannot tell which one it is\./.test(hcf.text), JSON.stringify(hcf));
    await no(page);
    check("u1 page two: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a detail fails, then a void before the confirm", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting();
    let failDetail = true;
    await tapAction(page, "ticket", () => (failDetail ? { status: 500, body: JSON.stringify({ error: "Something went wrong on the server." }) } : null));
    let band = await runCheckUI(page);
    check("u1 detail fails: the check could not finish, with Retry; the sale stays unresolved",
      /The check could not finish: Something went wrong on the server\./.test(band) && !!(await page.$("#oc-retry")) && (await attemptIn(page)).state === "unknown", band);
    failDetail = false;
    await page.click("#oc-retry");
    await page.waitForFunction(() => S.check && S.check.state === "done");
    band = await bandText(page);
    check("u1 detail fails: Retry finishes the check", /One ticket agrees with this sale: D-000003\./.test(band), band);
    // the cashier opens it; it is voided on another device before the confirm
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#screen-ticket .tk-status");
    sent.ticket.status = "void";
    await page.evaluate(() => go("#/review"));
    await page.waitForSelector("#oc-match");
    await page.click("#oc-match");
    await yes(page);
    await page.waitForSelector("#oc-note");
    check("u1 void: a ticket voided before the confirm leaves the sale unresolved, saying why",
      /D-000003 has been voided\. It cannot be this sale\./.test(await outcomeText(page)) && !(await page.$("#oc-match")) &&
      !(await page.$("#screen-receipt")) && (await attemptIn(page)).state === "unknown", await outcomeText(page));
    check("u1 void: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 mode switched during a Live case", async () => {
    const { ctx, page, errors } = await lostAfterPosting();
    await runCheckUI(page);
    await page.click("#oc-back");
    await page.waitForSelector("#oc-match");
    mock.switchModeBehind("training");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector("#oc-mode");
    check("u1 mode (Live case): after a switch only Switch back or the hand-off; nothing is matched or discarded",
      /The till is now in Training; this sale was sent in Live\. It can be checked only in Live\./.test(await outcomeText(page)) &&
      (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-switch,oc-handoff" && /Switch back to Live to check/.test(await page.textContent("#oc-switch")), await ids(page, "#post-outcome .oc-acts .btn"));
    check("u1 mode (Live case): the case keeps its mode", (await attemptIn(page)).mode === "live");
    await page.click("#oc-switch");
    await yes(page);
    await page.waitForFunction(() => S.mode === "live");
    await page.waitForSelector("#oc-check");
    check("u1 mode (Live case): switched back (Manage the till, its own confirm), it can be checked again", (await attemptIn(page)).state === "unknown");
    check("u1 mode (Live case): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 an attempt at 23:59 checked at 00:05", async () => {
    const y = mock.tkDate(1), start = Date.parse(y + "T18:59:00Z");      // 23:59 in Tashkent, yesterday
    const { ctx, page, errors, sent } = await lostAfterPosting({ clock: true, clockTime: start });
    sent.ticket.sold_at = y;
    await page.clock.setSystemTime(start + 6 * 60000);                     // 00:05
    const band = await runCheckUI(page);
    const f = await page.evaluate(() => S.tk.f);
    check("u1 midnight: the search runs from the attempt's own day through today, and finds it",
      f.from === y && f.to === mock.tkDate(-1) && /One ticket agrees with this sale: D-000003\./.test(band), JSON.stringify(f) + " " + band);
    check("u1 midnight: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 training: two identical test tickets", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "commit-abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    cloneTicket(lastTicket(), { ticket_id: tid(88), ticket_no: "T-000088", display_no: "T-000088" });
    check("u1 training: Check Tickets and Discard this test sale only; never This is the sale, no hand-off",
      (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check,oc-discard", await ids(page, "#post-outcome .oc-acts .btn"));
    await page.click("#oc-check");
    await page.waitForSelector("#check-band");
    await page.waitForFunction(() => document.querySelectorAll("#tk-list tbody tr").length === 2);
    check("u1 training: the list shows the test sales; the till does not match them", (await page.evaluate(() => S.tk.f.source)) === "training" &&
      (await page.evaluate(() => S.check)) === null);
    await page.click("#oc-back");
    await page.waitForSelector("#oc-discard");
    await page.click("#oc-discard");
    const cf = await cfInfo(page);
    check("u1 training: discard asks, naming the pieces and the total", cf.title === "Discard this test sale?" && /ZZ\.00\.30001/.test(cf.text) && /31 500 000/.test(cf.text), JSON.stringify(cf));
    await yes(page);
    await page.waitForSelector("#screen-sale #q");
    check("u1 training: discarded, the till is free; nothing was sent again", (await attemptIn(page)) === null && tap.n === 1 && posts() === 1);
    check("u1 training: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 mode switched during a Training case", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    mock.switchModeBehind("live");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector("#oc-mode");
    check("u1 mode (Training case): a switch to Live never makes it a Live one; no discard; Switch back to Training or hand off",
      (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-switch,oc-handoff" && /Switch back to Training to check/.test(await page.textContent("#oc-switch")) &&
      (await attemptIn(page)).mode === "training", await ids(page, "#post-outcome .oc-acts .btn"));
    check("u1 mode (Training case): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 mode switched: a resumed sale handed off", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "abort");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
    await page.click("#suspended");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 8);
    await toPay(page, { seller: null });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    mock.switchModeBehind("live");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector("#oc-handoff");
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForSelector("#screen-sale #case-band");
    const cb = norm(await page.textContent("#case-band"));
    check("u1 mode + draft: the hand-off goes ahead; the suspended sale is said to be readable only in its own mode, and kept",
      /Suspended sale #8 belongs to Training: it can be read only in that mode\./.test(cb) && (await casesIn(page))[0].draft_id === 8 && (await casesIn(page))[0].mode === "training", cb);
    check("u1 mode + draft: in the other mode the case can only wait (no Check, no Close: its suspended sale cannot be read here)",
      (await ids(page, "#case-band .btn")) === "", await ids(page, "#case-band .btn"));
    check("u1 mode + draft: nothing cancelled", !mock.state.calls.some((c) => c.action === "cancel_draft"));
    check("u1 mode + draft: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 lock during sending", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await tap.release("answer");              // the first attempt commits; its answer reaches a locked page
    await page.waitForTimeout(300);
    check("u1 lock: a late answer to a locked page changes nothing", (await attemptIn(page)).state === "sending" && (await page.evaluate(() => S.lastPosted)) === null);
    await login(page, "demo");
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 lock: the same account gets the frozen review back, status unknown", /reloaded or locked/.test(await outcomeText(page)) && !!(await page.$("#frozen-sale")));
    const band = await runCheckUI(page);
    check("u1 lock: Check Tickets finds the sale", /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.click("#oc-back"); await page.waitForSelector("#oc-match"); await page.click("#oc-match"); await yes(page);
    await page.waitForSelector("#screen-receipt");
    check("u1 lock: resolved by the match, one post request", tap.n === 1 && posts() === 1 && (await attemptIn(page)) === null);
    check("u1 lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 late success after another sign-in", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "nocrm");               // an ordinary seller: no Manage the till
    await page.waitForSelector("#unknown-notice");
    await tap.release("answer");              // the first attempt commits only now
    await page.waitForTimeout(300);
    const n = norm(await page.textContent("#unknown-notice"));
    check("u1 others: an ordinary seller sees only that a sale by its owner has an unknown status",
      /^A sale by Till Manager has an unknown status\./.test(n) && !(await page.$("#frozen-sale")) && !(await page.$("#post-outcome")) && !/ZZ\.00\.30001/.test(await page.textContent("#app")), n);
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForTimeout(300);
    check("u1 others: and cannot start a sale", !!(await page.$("#unknown-notice")) && !(await page.$("#q")));
    check("u1 others: the late success shows nothing without a verified ticket", !(await page.$("#screen-receipt")) && (await attemptIn(page)).state === "unknown" && tap.n === 1);
    check("u1 others: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 manager without the Clients right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", pass: "rep" });
    await postTap(page, "abort");
    await addLine(page, "2000000000031");
    await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); });
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    check("u1 owner: the seller who sent it sees the client; without Manage the till, no hand-off",
      /Соколова/.test(await page.textContent("#review-client")) && (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "boss");
    await page.waitForSelector("#frozen-sale");
    const txt = norm(await page.textContent("#screen-review"));
    check("u1 reconciliation: another manager sees the frozen sale read-only, without the client (no Clients right)",
      /A sale by Zz Rep A\./.test(txt) && /ZZ\.00\.30001/.test(txt) && !/Соколова/.test(txt) && !/DLD-9001/.test(txt) && !(await page.$("#review-client")) && !(await page.$("#post")), txt.slice(0, 300));
    check("u1 reconciliation: Check Tickets first; no hand-off before the check (P2-3)", (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check");
    await checkThenBack(page);
    check("u1 reconciliation: Check Tickets and the hand-off; a manager never posts as the seller", (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check,oc-handoff");
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForSelector("#screen-sale #case-band");
    const cb = norm(await page.textContent("#case-band"));
    check("u1 reconciliation: handed off by this manager; the till is free", /Handed off by Zz Floor Manager/.test(cb) && /Sent by Zz Rep A\./.test(cb) && !/Соколова/.test(cb) && !!(await page.$("#q")), cb);
    check("u1 reconciliation: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 post without Tickets", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "poster" });
    await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    check("u1 no Tickets right: the fallback text, no Check Tickets, no hand-off",
      /Your account cannot look up sales\. Ask a manager to check Tickets\./.test(await outcomeText(page)) && !(await page.$("#post-outcome .oc-acts")), await outcomeText(page));
    check("u1 no Tickets right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 hand-off at 31 s", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true, mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await onTheWire(tap);
    await page.clock.fastForward(31000);
    await unknownNow(page);
    check("u1 hand-off: not offered before a check (P2-3)", !(await page.$("#oc-handoff")));
    await checkThenBack(page);
    await page.click("#oc-handoff");
    const cf = await cfInfo(page);
    check("u1 hand-off: asks, naming the pieces and the total", cf.title === "Hand off this unresolved sale?" && /ZZ\.00\.30001/.test(cf.text) && /31 500 000/.test(cf.text), JSON.stringify(cf));
    check("u1 hand-off (UX-03 F6): the confirm says what the check found", /No ticket agrees with this sale\./.test(cf.text), cf.text);
    await yesClock(page);
    await page.waitForSelector("#screen-sale #case-band");
    const cb = norm(await page.textContent("#case-band"));
    check("u1 hand-off: the till is free; a band says 1 sale with unknown status, by whom and when",
      (await page.$$("#lines .line")).length === 0 && /^1 sale with unknown status/.test(cb) && /ZZ\.00\.30001/.test(cb) && /31 500 000/.test(cb) && /Handed off by Till Manager/.test(cb), cb);
    check("u1 hand-off: an open case in the tab, nothing left to send", (await casesIn(page)).length === 1 && (await attemptIn(page)) === null);
    check("u1 hand-off: the case can only be checked or closed", (await ids(page, "#case-band .btn")) === "case-check,case-close", await ids(page, "#case-band .btn"));
    await page.evaluate(() => postSale());
    await page.evaluate(() => { location.hash = "#/review"; });
    await page.waitForTimeout(200);
    check("u1 hand-off: the handed-off sale cannot be edited or posted", tap.n === 1 && (await page.evaluate(() => S.sale.lines.length)) === 0 && !(await page.$("#post")));
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    await page.waitForSelector("#case-band");
    await tap.release("answer");               // the first attempt commits after the reload
    await page.waitForTimeout(300);
    check("u1 hand-off: after the reload the first attempt commits: one post request in all, no success shown",
      tap.n === 1 && posts() === 1 && !(await page.$("#screen-receipt")) && !/Sale saved/.test(await page.textContent("#app")) && !!(await page.$("#case-band")));
    await page.click("#case-check");
    await page.waitForSelector("#screen-tickets #check-band");
    await checkDone(page);
    check("u1 case: Check Tickets again runs the same search", /One ticket agrees with this sale: D-000003\./.test(await bandText(page)), await bandText(page));
    await page.click("#oc-back");
    await page.waitForSelector("#case-band");
    await page.click("#case-close");
    await page.waitForSelector("#close-case-ok");
    await page.click("#close-case-ok");
    check("u1 case: closing needs a reason", await page.isVisible("#close-case-err") && !!(await casesIn(page)));
    await page.check('#close-case input[value="found"]');
    await page.click("#close-case-ok");
    await page.waitForSelector("#case-band", { state: "hidden" });
    check("u1 case: closed with a reason, the band goes", (await casesIn(page)) === null);
    check("u1 hand-off: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 the neutral text", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await postTap(page, (b, n) => (n === 1 ? "abort" : "pass"));
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    await checkThenBack(page);
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForSelector("#screen-sale #case-band");
    await readyToPost(page);                   // a new sale, entered from scratch, with the same piece
    mock.sellBehind("ZZ.00.30001");            // an unrelated sale takes the piece
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    check("u1 neutral: refused, never saying which sale took the piece",
      /Piece ZZ\.00\.30001 is not in stock\. It may have been sold by the unknown sale or by another sale\. Check Tickets\./.test(await outcomeText(page)), await outcomeText(page));
    check("u1 neutral: only Back to the sale, and the sentence follows the language", (await waysOn(page)) === "back*" &&
      await page.evaluate(() => { setLang("ru"); const r = document.querySelector("#post-outcome").textContent; setLang("en"); return /Изделия ZZ\.00\.\d+ нет в наличии\. Возможно/.test(r); }) && (await waysOn(page)) === "back*");
    check("u1 neutral: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 operator by seller label", async () => {
    // P1-1: the API names who entered a ticket by that person's seller label, here other than the sign-in name
    const { ctx, page, errors, sent } = await lostAfterPosting({ pass: "label" });
    const a = await attemptIn(page);
    check("u1 label: the account's seller label is kept with the attempt", a.account === "Zz Login Name" && a.label === "Zz Rep L." && sent.ticket.entered_by === "Zz Rep L.", JSON.stringify([a.account, a.label, sent.ticket.entered_by]));
    cloneTicket(sent, { ticket_id: tid(79), ticket_no: "D-000079", display_no: "D-000079", entered_by: "Zz Rep B." });
    const band = await runCheckUI(page);
    check("u1 label: the ticket entered under the seller label agrees; one entered by someone else does not",
      /2 with the same total\./.test(band) && /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    check("u1 label: a ticket that agrees: the sale is still of unknown status, only the ticket is posted", (await page.$eval('#oc-compare tr[data-key="status"]', (r) => [...r.querySelectorAll("td")].map((c) => c.textContent.trim()).join("|"))) === "Status unknown|Posted|");
    check("u1 label: Compare shows no difference for the operator", (await page.$$("#oc-compare tr.diff")).length === 0 && !(await page.$("#oc-op-note")));
    check("u1 label: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 operator label not known", async () => {
    // UX-03 F1 (replaces P1-1's "not counted"): without the seller label the page cannot tell that another "entered by" is
    // this account: a different cashier could have sold the same piece. The ticket is not taken as this sale.
    const { ctx, page, errors, sent } = await lostAfterPosting();
    sent.ticket.entered_by = "Zz Rep Q.";
    check("u1 label unknown: no label kept with the attempt", (await attemptIn(page)).label === null);
    const band = await runCheckUI(page);
    check("u1 label unknown: a ticket entered by another name does not agree; the band says the operator is unverified",
      /No ticket agrees with this sale\./.test(band) && /Operator unverified/.test(band) && !/One ticket agrees/.test(band), band);
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    const keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    const cmp = norm(await page.textContent("#oc-compare"));
    check("u1 label unknown: Compare marks the operator Operator unverified, with a note, and never says it agrees in every point",
      keys === "operator" && /Operator unverified/.test(await page.textContent('#oc-compare tr[data-key="operator"]')) &&
      /Zz Rep Q\./.test(await page.textContent("#oc-op-note")) && !/Agrees with the sale in every point/.test(cmp), keys + " " + cmp);
    await page.evaluate(() => go("#/review"));
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 label unknown: no This is the sale; the manager hand-off stays", !(await page.$("#oc-match")) && !!(await page.$("#oc-handoff")) && (await attemptIn(page)).state === "unknown");
    check("u1 label unknown: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 new sale after a hand-off while the first is in flight", async () => {
    // P2-2: the first request is still on its way after the hand-off; the new sale can be posted, the first is not sent again
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true, mode: "live" });
    const tap = await postTap(page, (b, n) => (n === 1 ? "hold" : "pass"));
    await readyToPost(page);
    await page.click("#post");
    await onTheWire(tap);
    await page.clock.fastForward(31000);
    await unknownNow(page);
    await checkThenBack(page);
    await page.click("#oc-handoff");
    await yesClock(page);
    await page.waitForSelector("#screen-sale #case-band");
    await addLine(page, "2000000000086");
    await toPay(page);
    await addPay(page, "cash", "99 000 000");
    await toReview(page);
    check("u1 in flight: the new sale's Post is enabled", await page.$eval("#post", (b) => !b.disabled));
    check("u1 in flight: still exactly one request for the first sale", tap.n === 1, String(tap.n));
    await page.click("#post");
    await page.waitForSelector("#screen-receipt");
    check("u1 in flight: the new sale posts; the first is never sent again", tap.n === 2 && posts() === 1 &&
      mock.state.calls.filter((c) => c.action === "post" && c.sale.lines[0].price_uzs === 31500000).length === 0, tap.n + "/" + posts());
    check("u1 in flight: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 manager without the post right", async () => {
    // P3-5: the suspended sale cannot be read without the post right: the box says so, the hand-off goes ahead
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", pass: "rep" });
    await postTap(page, "abort");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
    await page.click("#suspended");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 8);
    await toPay(page, { seller: null });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "keeper");
    await page.waitForSelector("#frozen-sale");
    await checkThenBack(page);
    const t = await outcomeText(page);
    check("u1 no post right: the box says the suspended sale could not be read", /Suspended sale #8 could not be read/.test(t), t);
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForFunction(() => !S.attempt);
    const c = await casesIn(page);
    check("u1 no post right: the hand-off is not blocked; the case keeps the draft id", !!c && c.length === 1 && c[0].draft_id === 8 && (await attemptIn(page)) === null, JSON.stringify(c));
    check("u1 no post right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 the attempt's Tashkent day", async () => {
    // P3-6: 19:30 UTC is already the next day in Tashkent; the search runs from that day through tomorrow
    const at = Date.parse(mock.tkDate(1) + "T19:30:00Z");
    const day = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
    const { ctx, page, errors } = await lostAfterPosting({ clock: true, clockTime: at });
    const a = await attemptIn(page);
    await runCheckUI(page);
    const f = await page.evaluate(() => S.tk.f);
    check("u1 Tashkent day: from the attempt's Tashkent day (the next calendar day) through tomorrow",
      a.at.slice(0, 10) === mock.tkDate(1) && f.from === day(at) && f.from !== mock.tkDate(1) && f.to === day(at + 86400e3), JSON.stringify([a.at, f]));
    check("u1 Tashkent day: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 client name with the CRM right", async () => {
    // P3-7: with the Clients right, a new client's name missing from the ticket counts as a difference
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const r = await page.evaluate(() => {
      const subj = { mode: "live", account: S.name, label: null, total: 0, sale: { lines: [], payments: [], new_client: { name: "Zz New Person" } } };
      const doc = (name) => ({ ticket: { source: "delardi", status: "posted", client_id: "PRS-1", walk_in: false, entered_by: S.name }, lines: [], payments: [], client_name: name });
      const same = (d) => compareRows(subj, d).find((x) => x.key === "client").same;
      return [S.rights.crm, same(doc(null)), same(doc("Zz New Person")), same(doc("Zz Other"))];
    });
    check("u1 client: with the Clients right a missing name differs; the same name agrees", JSON.stringify(r) === "[true,false,true,false]", JSON.stringify(r));
    check("u1 client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 401 refused sale and the Clients right now", async () => {
    // review P2-1: a sale a 401 refused comes back only with the client fields this account may see now (as draftToSale);
    // P3-2: it is taken only once the tab has let it go, and a kept sale from another account is dropped with it
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    const r = await page.evaluate(() => {
      const line = { piece_id: "p1", serial: "ZZ.00.30001", price_uzs: 1 };
      const put = (sale) => sessionStorage.setItem("sales_refused_sale", JSON.stringify({ account: S.name, mode: S.mode,
        sale: Object.assign(newSale(), { lines: [line], payments: [] }, sale), lastPct: null, text: "x" }));
      const out = [];
      put({ client_id: "DLD-9001", client_name: "Zz Secret Name" });
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, sale: { lines: [{ serial: "OTHER" }], payments: [] }, lastPct: null }));
      out.push([takeRefused(), S.sale.client_id, S.sale.client_name, sessionStorage.getItem("sales_kept_sale")]);
      put({ new_client: { name: "Zz New Person", phone: "+998901112233" } });
      takeRefused();
      out.push([S.sale.new_client || null, S.sale.held_new]);
      const rights = S.rights;
      S.rights = Object.assign({}, rights, { crm: true, crm_edit: false });
      put({ new_client: { name: "Zz New Person", phone: "+998901112233" } });
      takeRefused();
      out.push([S.sale.new_client || null, S.sale.held_new]);
      S.rights = rights;
      // the tab cannot let it go: it is not taken (it would come back a second time)
      S.sale = newSale();
      put({});
      const orig = storeJSON;
      window.storeJSON = (k, v) => (k === "sales_refused_sale" && v === null ? false : orig(k, v));
      out.push([takeRefused(), S.sale.lines.length]);
      window.storeJSON = orig;
      sessionStorage.removeItem("sales_refused_sale");
      return out;
    });
    check("u1 401 refused, no Clients right: the client reference comes back, its name does not; the other kept sale is dropped",
      JSON.stringify(r[0]) === JSON.stringify([1, "DLD-9001", null, null]), JSON.stringify(r[0]));
    check("u1 401 refused, no Clients right: a new client is only said to be held, with no name and no form",
      JSON.stringify(r[1]) === JSON.stringify([null, { name: null }]), JSON.stringify(r[1]));
    check("u1 401 refused, Clients view right only: held with its name, no form",
      JSON.stringify(r[2]) === JSON.stringify([null, { name: "Zz New Person" }]), JSON.stringify(r[2]));
    check("u1 401 refused: not taken when the tab cannot clear it", JSON.stringify(r[3]) === JSON.stringify([0, 0]), JSON.stringify(r[3]));
    check("u1 401 refused and the Clients right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 401 refused with a client, back to an account without the Clients right", async () => {
    // review P2-1, end to end: posted with a client by the owner with the Clients right; the 401 locks the page; the owner
    // signs in again after the right was taken away: the sale comes back with the reference only
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    const tap = await postTap(page, "hold");
    await addLine(page, "2000000000031");
    await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); });
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    mock.state.sessions.clear();
    await tap.release("answer");
    await page.waitForTimeout(300);
    await login(page, "repnocrm");
    await page.waitForFunction(() => S.sale.lines.length === 1);
    const st = await page.evaluate(() => [S.sale.client_id, S.sale.client_name, !S.attempt]);
    check("u1 401 refused, right taken away: the sale is back with the reference, without the client's name",
      JSON.stringify(st) === JSON.stringify(["DLD-9001", null, true]) && !/Соколова/.test(await page.textContent("#app")), JSON.stringify(st));
    check("u1 401 refused, right taken away: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 draft compared: what could be compared", async () => {
    // review P3-3: new clients are compared by name where both are known and the Clients right allows; a field that
    // could not be compared is never said to agree
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const r = await page.evaluate(() => {
      const l = { piece_id: "p1", serial: "ZZ1", price_uzs: 100, discount_pct: 0, seller: null };
      const s = (o) => Object.assign(newSale(), { seller: "Zz Rep A.", lines: [l] }, o);
      const d = (o) => Object.assign({ draft_id: 8, seller: "Zz Rep A.", client_id: null, walk_in: false, lines: [Object.assign({}, l)] }, o);
      const out = {};
      out.otherName = draftDiffs(d({ has_new_client: true, new_client: { name: "Zz Other" } }), s({ new_client: { name: "Zz New Person" } }));
      out.sameName = draftDiffs(d({ has_new_client: true, new_client: { name: " zz new person" } }), s({ new_client: { name: "Zz New Person" } }));
      const rights = S.rights;
      S.rights = Object.assign({}, rights, { crm: false, crm_edit: false });
      out.noRight = draftDiffs(d({ has_new_client: true, new_client: { name: "Zz Other" } }), s({ new_client: { name: "Zz New Person" } }));
      out.heldNoName = draftDiffs(d({ has_new_client: true }), s({ held_new: { name: null } }));
      S.rights = rights;
      out.noPrice = draftDiffs(d({ walk_in: true, lines: [Object.assign({}, l, { price_uzs: null })] }), s({ walk_in: true }));
      out.textAll = draftNoteText(8, { off: [], unchecked: [] });
      out.textSome = draftNoteText(8, { off: [], unchecked: ["prices", "client"] });
      out.textOff = draftNoteText(8, { off: ["discount"], unchecked: ["client"] });
      return out;
    });
    const j = (x) => JSON.stringify(x);
    check("u1 draft compared: another new client's name differs", j(r.otherName) === j({ off: ["client"], unchecked: [] }), j(r.otherName));
    check("u1 draft compared: the same new client's name agrees", j(r.sameName) === j({ off: [], unchecked: [] }), j(r.sameName));
    check("u1 draft compared: without the Clients right a new client cannot be compared by name", j(r.noRight) === j({ off: [], unchecked: ["client"] }) && j(r.heldNoName) === j({ off: [], unchecked: ["client"] }), j(r.noRight) + j(r.heldNoName));
    check("u1 draft compared: a piece with no price in Inventory: prices not compared", j(r.noPrice) === j({ off: [], unchecked: ["prices"] }), j(r.noPrice));
    check("u1 draft compared: every field compared: the full sentence",
      r.textAll === "Suspended sale #8 is still on file and agrees with this sale in pieces, prices, discounts, sellers and client.", r.textAll);
    check("u1 draft compared: what was not compared is left out of agreement and said",
      r.textSome === "Suspended sale #8 is still on file and agrees with this sale in pieces, discounts and sellers. Could not be compared: the prices, the client.", r.textSome);
    check("u1 draft compared: differs, and what could not be compared",
      r.textOff === "Suspended sale #8 is on file but differs from this sale. That does not prove anything about this sale. Differs in: the discount. Could not be compared: the client.", r.textOff);
    check("u1 draft compared (what could be): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 compare: a ticket with no operator", async () => {
    // review P3-4: a blank "entered by" is a plain difference, never "Operator unverified"
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const r = await page.evaluate(() => {
      const subj = { mode: "live", account: S.name, label: null, total: 0, sale: { lines: [], payments: [], walk_in: true } };
      const doc = (by) => ({ ticket: { source: "delardi", status: "posted", walk_in: true, entered_by: by }, lines: [], payments: [] });
      const op = (d) => { const x = compareRows(subj, d).find((y) => y.key === "operator"); return [x.same, x.unverified]; };
      return [op(doc(null)), op(doc("  ")), op(doc("Zz Someone Else"))];
    });
    check("u1 compare: no operator on the ticket: a plain difference; another name: unverified",
      JSON.stringify(r) === JSON.stringify([[false, false], [false, false], [false, true]]), JSON.stringify(r));
    check("u1 compare (no operator): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 RU wording", async () => {
    // P3-10: counted words agree with the number; "sent" rather than "posted"; "read since"
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const r = await page.evaluate(() => {
      setLang("ru");
      const agree = (n) => tr("{n} agree with this sale, so the till cannot tell which one it is.", { n: pl(n, "tkRead") });
      const out = [agree(2), agree(5), tr("A sale by {name} has an unknown status.", { name: "X" }),
        tr("{n} read since {d}; {m} with the same total.", { n: pl(5, "tkRead"), d: "20.12.2026", m: 1 })];
      setLang("en");
      out.push(agree(2));
      return out;
    });
    check("u1 RU: 2 чека, 5 чеков", /совпадают 2 чека,/.test(r[0]) && /совпадают 5 чеков,/.test(r[1]), r.join(" | "));
    check("u1 RU: отправил(а), not провёл(а)", /отправил\(а\) X/.test(r[2]) && !/провёл/.test(r[2]), r[2]);
    check("u1 RU: Прочитано … начиная с", /^Прочитано 5 чеков начиная с 20\.12\.2026; с той же суммой: 1\.$/.test(r[3]), r[3]);
    check("u1 EN: 2 tickets agree", /^2 tickets agree with this sale, so the till cannot tell which one it is\.$/.test(r[4]), r[4]);
    check("u1 RU wording: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a kept sale that cannot be read", async () => {
    // P3-11: an attempt in the tab that cannot be read is dropped at boot, and the till says so in one line
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("u1 unreadable: nothing to say on a clean start", !(await page.$("#oc-lost")));
    await page.evaluate(() => sessionStorage.setItem("sales_post_attempt", "{broken"));
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    await page.waitForSelector("#screen-sale #oc-lost");
    const t = norm(await page.textContent("#oc-lost"));
    check("u1 unreadable: one line says a kept sale could not be read; check Tickets",
      /A sale kept in this tab could not be read\./.test(t) && /check Tickets/.test(t) && (await attemptIn(page)) === null && !!(await page.$("#q")), t);
    await page.click("#oc-lost-ok");
    await page.waitForSelector("#oc-lost", { state: "detached" });
    check("u1 unreadable: the line can be closed", !(await page.$("#oc-lost")));
    check("u1 unreadable: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 frozen: unload asks", async () => {
    // P2-4: closing or reloading the tab while a sale's status is unknown asks first; with nothing sent it does not
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "abort");
    await readyToPost(page);
    check("u1 unload: a sale on screen, nothing sent: no question", (await unloadAsks(page)) === false);
    await page.click("#post");
    await unknownNow(page);
    check("u1 unload: status unknown: the browser asks", (await unloadAsks(page)) === true);
    check("u1 unload: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 frozen: leaving to another tool asks once", async () => {
    // review P2: Leave on the till's own question is the answer; the browser's unload question is not asked again
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    const leaveQ = () => page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    await page.click(".kit-head a.kit-brand");
    await leaveQ();
    await no(page); await page.waitForTimeout(150);
    check("u1 leave once: Stay keeps the till, and closing or reloading the tab still asks", page.url().startsWith(PAGE_URL) && (await unloadAsks(page)) === true);
    // the till's unload question runs first (registered at load); a later listener records what it decided
    await page.evaluate(() => window.addEventListener("beforeunload", (e) => { sessionStorage.setItem("qa_unload", e.defaultPrevented ? "asked" : "quiet"); }));
    await page.click(".kit-head a.kit-brand");
    await leaveQ();
    await yes(page);
    let left = true;
    try { await page.waitForURL(ROOT, { timeout: 4000 }); } catch (e) { left = false; }
    const rec = await page.evaluate(() => sessionStorage.getItem("qa_unload"));
    check("u1 leave once: Leave goes to the landing page and the browser does not ask a second time", left && rec === "quiet", page.url() + " " + rec);
    check("u1 leave once: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* ---------------- UX-03 (GPT's review of slice 6.0): F2 to F5 and the screenshot points */
  await run("u1 401 then another seller signs in", async () => {
    // F2: the 401 is this request's own refusal; the sale goes back only to the account that sent it
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    mock.state.sessions.clear();
    await page.click("#post");
    await handedOver(page);
    await login(page, "nocrm");                // another seller signs in right after the 401
    await page.waitForTimeout(300);
    check("u1 401 other seller: does not inherit the basket and cannot post it",
      (await page.evaluate(() => S.sale.lines.length)) === 0 && !(await page.$("#post")) && !/ZZ\.00\.30001/.test(await page.textContent("#app")) && tap.n === 1,
      String(await page.evaluate(() => S.sale.lines.length)));
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "demo");                 // the account that sent it
    await page.waitForFunction(() => S.sale.lines.length === 1);
    check("u1 401 other seller: the original account still gets its sale back, editable, not posted",
      (await page.evaluate(() => S.sale.lines[0].serial + "/" + !S.attempt)) === "ZZ.00.30001/true" && tap.n === 1 && posts() === 1);
    check("u1 401 other seller: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a late 401 after a lock", async () => {
    // F2: the page locked while sending; the 401 comes back late. A different seller signs in: nothing of it
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    mock.state.sessions.clear();
    const late = await tap.release("answer");          // the stand-in answers 401: that session is not valid
    await page.waitForTimeout(300);
    const kept = await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"));
    check("u1 late 401: the answer was a 401, and the ordinary kept-sale slot holds nothing", /session is not valid/.test(JSON.stringify(late)) && kept === null, String(kept));
    await login(page, "nocrm");
    await page.waitForTimeout(300);
    check("u1 late 401: a different seller does not inherit the basket and cannot post it",
      (await page.evaluate(() => S.sale.lines.length)) === 0 && !(await page.$("#post")) && !/ZZ\.00\.30001/.test(await page.textContent("#app")) && tap.n === 1);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "demo");
    await page.waitForFunction(() => S.sale.lines.length === 1);
    check("u1 late 401: the original account gets its sale back, editable (the 401 posted nothing)",
      (await page.evaluate(() => S.sale.lines[0].serial + "/" + !S.attempt)) === "ZZ.00.30001/true" && tap.n === 1 && posts() === 1);
    check("u1 late 401: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a late 401 after another sign-in on the same page", async () => {
    // F2: the answer to the first session's post comes back after another person signed in on this page: it is stale.
    // It neither locks the new session nor ends the attempt or hands its basket to anyone.
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await onTheWire(tap);
    const first = await page.evaluate(() => S.token);
    const other = mock.signIn("nocrm");
    await page.evaluate((o) => { S.token = o.token; S.name = o.name; S.rights = o.rights; }, other);   // as a sign-in in this page would
    mock.state.sessions.delete(first);
    await tap.release("answer");
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => [S.locked, S.attempt && S.attempt.state, S.sale.lines.length, sessionStorage.getItem("sales_refused_sale"), sessionStorage.getItem("sales_kept_sale")]);
    check("u1 stale 401: the new session is not locked, the attempt is not ended (status unknown), no basket handed on",
      JSON.stringify(st) === JSON.stringify([false, "unknown", 0, null, null]), JSON.stringify(st));
    check("u1 stale 401: the ignored answer leaves the attempt unknown, not stuck sending (review P3-1)",
      (await page.evaluate(() => S.attempt && S.attempt.why)) === "unexpected");
    check("u1 stale 401: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* UX-03 F9: two 401 refusals in one tab. Each refused sale is kept in the tab for its own account and mode; a second
     refusal never replaces the first. A: Till Manager (demo), B: Zz Rep A. (rep), with baskets that can be told apart. */
  for (const order of [["demo", "rep"], ["rep", "demo"]]) {
    await run("u1 two 401 refusals, restored " + order.join(" then "), async () => {
      const SER = { demo: "ZZ.00.30001", rep: "ZZ.00.40001" };
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      const tap = await postTap(page, "pass");
      const tickets = mock.state.tickets.length;
      await readyToPost(page);                        // A's basket: ZZ.00.30001
      mock.state.sessions.clear();
      await page.click("#post");
      await handedOver(page);
      await login(page, "rep");                       // B signs in: the till is empty
      await page.waitForTimeout(300);
      const empty = await page.evaluate(() => S.sale.lines.length);
      await addLine(page, "2000000000048");           // B's basket: ZZ.00.40001
      await toPay(page);
      await addPay(page, "transfer", "245 000 000");
      await toReview(page);
      mock.state.sessions.clear();
      await page.click("#post");
      await page.waitForFunction(() => S.locked && !S.attempt);
      const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_refused_sale") || "null"));
      check(`u1 two 401 (${order.join(" then ")}): B saw an empty till; both refused sales are kept, each for its own account`,
        empty === 0 && Array.isArray(kept) && kept.length === 2 &&
        JSON.stringify(kept.map((k) => [k.account, k.sale.lines.map((l) => l.serial).join()])) === JSON.stringify([["Till Manager", SER.demo], ["Zz Rep A.", SER.rep]]),
        JSON.stringify(kept && kept.map ? kept.map((k) => [k.account, k.sale.lines.map((l) => l.serial)]) : kept));
      const got = [];
      for (const who of order.concat(order)) {        // each account twice: the second time nothing comes back
        await page.evaluate(() => { if (!S.locked) { S.sale = newSale(); lockDown(); } });
        await login(page, who);
        await page.waitForTimeout(300);
        got.push(await page.evaluate(() => [S.name, S.sale.lines.map((l) => l.serial).join(), !S.attempt, !!(S.refusal && S.refusal.sale === S.sale)]));
      }
      const want = order.concat(order).map((who, i) => [who === "demo" ? "Till Manager" : "Zz Rep A.", i < 2 ? SER[who] : "", true, i < 2]);
      check(`u1 two 401 (${order.join(" then ")}): each sale comes back once, to its own account only, with its refusal`,
        JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
      check(`u1 two 401 (${order.join(" then ")}): nothing posted, nothing left in the tab`,
        tap.n === 2 && mock.state.tickets.length === tickets && (await page.evaluate(() => sessionStorage.getItem("sales_refused_sale"))) === null,
        JSON.stringify([tap.n, mock.state.tickets.length - tickets]));
      check(`u1 two 401 (${order.join(" then ")}): no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("u1 two refused sales, Russian", async () => {
    // the refusal is kept as sent; with the second sentence joined to it, both are still in Russian on the Russian till
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    const t = await page.evaluate(() => {
      setLang("ru");
      const ent = (serial) => ({ account: S.name, mode: S.mode, lastPct: null, text: "Your session has expired. Enter your passcode again.",
        sale: Object.assign(newSale(), { lines: [{ piece_id: serial, serial, price_uzs: 1 }], payments: [] }) });
      sessionStorage.setItem("sales_refused_sale", JSON.stringify([ent("B1"), ent("B2")]));
      takeRefused();
      return refusalBox().querySelector(".err-t").textContent;
    });
    check("u1 two refused sales, Russian: no English in the box", /[а-я]/.test(t) && !/[A-Za-z]/.test(t) && /Ещё одна/.test(t), t);
    check("u1 two refused sales, Russian: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 refused sales kept as a list", async () => {
    // F9: takeRefused takes only the entry it restores; a write that fails leaves every entry; an unreadable entry is
    // dropped alone; the old single-entry form is still read; the same account refused twice in a mode keeps both
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    const r = await page.evaluate(() => {
      const K = "sales_refused_sale";
      const ent = (account, serial, extra) => Object.assign({ account, mode: S.mode, lastPct: null, text: "refused " + serial,
        sale: Object.assign(newSale(), { lines: [{ piece_id: serial, serial, price_uzs: 1 }], payments: [] }) }, extra || {});
      const list = () => JSON.parse(sessionStorage.getItem(K) || "null");
      const sers = () => (list() || []).map((k) => k.account + ":" + k.sale.lines[0].serial).join();
      const out = [];
      // [0] a write that fails: nothing taken, both entries still there
      sessionStorage.setItem(K, JSON.stringify([ent("Till Manager", "A1"), ent(S.name, "B1")]));
      const orig = storeJSON;
      window.storeJSON = (k, v) => (k === K ? false : orig(k, v));
      out.push([takeRefused(), S.sale.lines.length, sers()]);
      window.storeJSON = orig;
      // [1] taken: only its own entry goes
      out.push([takeRefused(), S.sale.lines[0].serial, sers()]);
      // [2] an unreadable entry is dropped, the good ones stay
      S.sale = newSale();
      sessionStorage.setItem(K, JSON.stringify([{ account: S.name }, ent("Till Manager", "A1"), ent(S.name, "B2")]));
      out.push([takeRefused(), S.sale.lines[0].serial, sers()]);
      // [3] the single entry an earlier till kept (one object, not a list) is still read
      S.sale = newSale();
      sessionStorage.setItem(K, JSON.stringify(ent(S.name, "B3")));
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      // [4] the same account and mode refused twice: the older comes back first, and the box says another is waiting
      S.sale = newSale();
      sessionStorage.setItem(K, JSON.stringify([ent(S.name, "B4"), ent(S.name, "B5")]));
      out.push([takeRefused(), S.sale.lines[0].serial, sers(), /Another sale refused/.test(refusalBox().textContent)]);
      // [5] the waiting one does not come back over a sale kept on screen at the lock; it stays, and is said to wait
      S.sale = newSale();
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, sale: { lines: [{ serial: "ON-SCREEN" }], payments: [] }, lastPct: null }));
      out.push([takeRefused(), sers(), sessionStorage.getItem("sales_kept_sale") !== null]);
      // [6] with nothing kept on screen, it comes back
      sessionStorage.removeItem("sales_kept_sale");
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      // [7] a sale kept in the other mode does not hold the waiting one back (takeKeptSale would not bring it back)
      S.sale = newSale();
      const other = S.mode === "live" ? "training" : "live";
      sessionStorage.setItem(K, JSON.stringify([ent(S.name, "B7", { waiting: true })]));
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: other, sale: { lines: [{ serial: "OTHER" }], payments: [] }, lastPct: null }));
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      // [8] nor does a kept value that cannot be read, or one with no lines
      for (const bad of ["{broken", JSON.stringify({ mode: S.mode, sale: {} })]) {
        S.sale = newSale();
        sessionStorage.setItem(K, JSON.stringify([ent(S.name, "B8", { waiting: true })]));
        sessionStorage.setItem("sales_kept_sale", bad);
        out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      }
      // [10] an entry with a blank account is not read: dropped, the good one comes back
      S.sale = newSale();
      sessionStorage.removeItem("sales_kept_sale");
      sessionStorage.setItem(K, JSON.stringify([ent("", "X1"), ent("   ", "X2"), ent(S.name, "B9")]));
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K), validRefused(ent("", "X3"))]);
      return out;
    });
    check("u1 refused list: a write that fails takes nothing and keeps both entries",
      JSON.stringify(r[0]) === JSON.stringify([0, 0, "Till Manager:A1,Zz Rep A.:B1"]), JSON.stringify(r[0]));
    check("u1 refused list: only the restored entry is taken", JSON.stringify(r[1]) === JSON.stringify([1, "B1", "Till Manager:A1"]), JSON.stringify(r[1]));
    check("u1 refused list: an unreadable entry is dropped alone", JSON.stringify(r[2]) === JSON.stringify([1, "B2", "Till Manager:A1"]), JSON.stringify(r[2]));
    check("u1 refused list: the earlier single-entry form is read", JSON.stringify(r[3]) === JSON.stringify([1, "B3", null]), JSON.stringify(r[3]));
    check("u1 refused list: same account twice, the older first and another said to wait",
      JSON.stringify(r[4]) === JSON.stringify([1, "B4", "Zz Rep A.:B5", true]), JSON.stringify(r[4]));
    check("u1 refused list: the waiting one never comes back over a sale kept on screen",
      JSON.stringify(r[5]) === JSON.stringify([0, "Zz Rep A.:B5", true]), JSON.stringify(r[5]));
    check("u1 refused list: then it comes back, and the tab holds nothing", JSON.stringify(r[6]) === JSON.stringify([1, "B5", null]), JSON.stringify(r[6]));
    check("u1 refused list: a sale kept in the other mode does not hold the waiting one back",
      JSON.stringify(r[7]) === JSON.stringify([1, "B7", null]), JSON.stringify(r[7]));
    check("u1 refused list: a kept value that cannot be read does not hold it back", JSON.stringify(r[8]) === JSON.stringify([1, "B8", null]), JSON.stringify(r[8]));
    check("u1 refused list: a kept value with no lines does not hold it back", JSON.stringify(r[9]) === JSON.stringify([1, "B8", null]), JSON.stringify(r[9]));
    check("u1 refused list: an entry with a blank account is dropped", JSON.stringify(r[10]) === JSON.stringify([1, "B9", null, false]), JSON.stringify(r[10]));
    check("u1 refused list: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 refused sale waits: one toast", async () => {
    // the waiting refused sale is held back by the sale kept on screen: one toast says both, neither overwrites the other
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    await page.evaluate(() => {
      sessionStorage.setItem("sales_refused_sale", JSON.stringify([{ account: S.name, mode: S.mode, lastPct: null, waiting: true, text: "refused W1",
        sale: Object.assign(newSale(), { lines: [{ piece_id: "W1", serial: "W1", price_uzs: 1 }], payments: [] }) }]));
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, lastPct: null,
        sale: Object.assign(newSale(), { lines: [{ piece_id: "K1", serial: "K1", price_uzs: 1 }], payments: [] }) }));
    });
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    const t = await page.textContent("#toast");
    const st = await page.evaluate(() => [S.sale.lines[0].serial, JSON.parse(sessionStorage.getItem("sales_refused_sale")).length]);
    check("u1 refused waits: the kept sale is back, the refused one still in the tab", JSON.stringify(st) === JSON.stringify(["K1", 1]), JSON.stringify(st));
    check("u1 refused waits: one toast says the kept sale and the waiting one",
      /sale in progress is kept: 1 piece/.test(t) && /Another sale refused when the session ended is still kept/.test(t), t);
    check("u1 refused waits: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 client hidden without the Clients right", async () => {
    // F4: the CURRENT Clients right decides every client field, in the frozen review and in Compare, for owner and manager
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", pass: "rep" });
    await postTap(page, "commit-abort");
    await addLine(page, "2000000000031");
    await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); });
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    const sent = lastTicket();
    const hidden = async (who) => {
      const rv = norm(await page.textContent("#screen-review"));
      check(`u1 no Clients right (${who}): the frozen review shows no client name or id`, !/DLD-9001/.test(rv) && !/Соколова/.test(rv) && !(await page.$("#review-client")), rv.slice(0, 300));
      await runCheckUI(page);
      await openCompare(page, sent.ticket.ticket_id);
      const cells = await page.$$eval('#oc-compare tr[data-key="client"] td', (ts) => ts.map((t) => t.textContent));
      const cmp = norm(await page.textContent("#oc-compare"));
      check(`u1 no Clients right (${who}): Compare shows no client id or name, in the cells or the summary`,
        !/DLD-9001/.test(cmp) && !/Соколова/.test(cmp) && cells.length >= 2 && cells[0] === cells[1] && /Client not shown/.test(cells[0]), JSON.stringify(cells) + " " + cmp);
      check(`u1 no Clients right (${who}): the client still counts by reference (no difference)`, !/client/.test(await diffKeys(page)), await diffKeys(page));
      await page.evaluate(() => go("#/review"));
      await page.waitForSelector("#post-outcome.unknown");
    };
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "boss");                 // a manager without the Clients right
    await page.waitForSelector("#frozen-sale");
    await hidden("manager");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "repnocrm");             // the owner, whose Clients right was taken away before signing in again
    await page.waitForSelector("#frozen-sale");
    check("u1 no Clients right (owner): it is the owner's own review", /Review the sale/.test(await page.textContent("#screen-review h1")));
    await hidden("owner");
    check("u1 no Clients right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  for (const kind of ["unchanged", "discount", "client"]) {
    await run("u1 draft compared: " + kind, async () => {
      // F5: "as it was sent" only when every field the suspended sale holds agrees; it never proves the sale was posted
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      await postTap(page, "abort");
      await addLine(page, "2000000000031");
      await page.selectOption("#seller", "Zz Rep A.");
      await page.click("#walk-in");
      await page.click("#suspend");
      await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
      await page.click("#suspended");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 8);
      let amount = "31 500 000";
      if (kind === "discount") { await page.fill("#lines .line:nth-child(1) input.l-disc", "5"); await page.dispatchEvent("#lines .line:nth-child(1) input.l-disc", "change"); amount = "29 925 000"; }
      if (kind === "client") await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); renderAll(); });
      await toPay(page, { seller: null, walkIn: false });
      await addPay(page, "cash", amount);
      await toReview(page);
      await page.click("#post");
      await unknownNow(page);
      await runCheckUI(page);
      await page.click("#oc-back");
      await page.waitForSelector("#post-outcome.unknown");
      const t = await outcomeText(page);
      if (kind === "unchanged") check("u1 draft compared: unchanged: on file and agreeing, saying what was compared",
        /Suspended sale #8 is still on file and agrees with this sale in pieces, prices, discounts, sellers and client\./.test(t), t);
      else check(`u1 draft compared: same pieces and seller, other ${kind}: reported as different, proving nothing`,
        /Suspended sale #8 is on file but differs from this sale\. That does not prove anything about this sale\./.test(t) && new RegExp("Differs in: [^.]*" + (kind === "discount" ? "discount" : "client")).test(t) && !/as it was sent/.test(t), t);
      check(`u1 draft compared: ${kind}: the draft id is kept`, (await attemptIn(page)).draft_id === 8);
      check(`u1 draft compared: ${kind}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  for (const vp of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1280, height: 800 }]) {
    for (const lang of ["en", "ru"]) {
      const L = `u1 ${vp.width} ${lang}: `;
      await run(L + "outcome", async () => {
        const { ctx, page, errors } = await setup(browser, vp, { mode: "live", touch: vp.width < 1280 });
        await postTap(page, "abort");
        if (lang === "ru") await page.evaluate(() => setLang("ru"));
        await readyToPost(page);
        await page.click("#post");
        await unknownNow(page);
        const t = await outcomeText(page);
        check(L + "the box in the screen's language", lang === "ru" ? t.includes(UNKNOWN_RU) && /Проверить Чеки/.test(t) : t.includes(UNKNOWN_EN) && /Check Tickets/.test(t), t);
        check(L + "frozen review: no sideways scroll", await noHScroll(page));
        check(L + "frozen review: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        await shot(page, `u1-unknown-${vp.width}-${lang}`);
        await checkThenBack(page);
        await page.click("#oc-handoff");
        await yes(page);
        await page.waitForSelector("#screen-sale #case-band");
        const cb = norm(await page.textContent("#case-band"));
        check(L + "the case band in the screen's language", lang === "ru" ? /^1 продажа с неизвестным статусом/.test(cb) : /^1 sale with unknown status/.test(cb), cb);
        check(L + "case band: no sideways scroll", await noHScroll(page));
        check(L + "case band: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        await shot(page, `u1-case-${vp.width}-${lang}`);
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }
  await run("refusals in Russian", async () => {
    const { list, missing } = knownRefusalSentences();
    check("refusals: every value in the sources' sentences has a sample here", missing.length === 0, missing.join(" | "));
    // the reading itself: a sentence of each source is in the list, so an empty list cannot pass
    const has = (s) => list.some(([x]) => x === s);
    check("refusals: the list holds the sources' sentences", list.length > 90 && has("piece ZZ.00.30001 is not in stock") && has("piece ZZ.00.30001 is in suspended sale 7") && has("That is not a phone number.") &&
      has("The price of piece ZZ.00.30001 is 33 000 000 so'm in Inventory. Remove the piece and add it again.") && has("choose a seller: Zz Rep B. is not a current sales rep") &&
      has("Colibri receipt 104233 is already on sale D-000002") && has("A sale can hold at most 50 pieces.") && has("price_uzs must be a number.") && has("That is not a valid piece reference.") &&
      has("Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount."), list.length + ": " + list.map(([s]) => s).join(" | "));
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const uncovered = await page.evaluate((all) => POST_REFUSALS.concat(SESSION_REFUSALS).filter((re) => !all.some((s) => re.test(s))).map(String), list.map(([s]) => s));
    check("refusals: every pattern of POST_REFUSALS has a sentence in the list", uncovered.length === 0, uncovered.join(" | "));
    const said = (l) => page.evaluate(([l, all]) => { setLang(l); return all.map((s) => serverText(s)); }, [l, list.map(([s]) => s)]);
    const ru = await said("ru"), en = await said("en");
    const latin = (t, keep) => keep.reduce((x, k) => x.split(k).join(""), t).replace(/Colibri|CRM|Delardi/g, "").match(/[A-Za-z]+/g);
    const bad = list.map(([s, keep], i) => [s, ru[i], keep]).filter(([s, t, keep]) => t === s || !/[а-яё]/i.test(t) || latin(t, keep) || /[{}]|undefined|null/.test(t));
    check("refusals: every one of them is in Russian on the Russian till", bad.length === 0, bad.length + ": " + bad.map(([s, t]) => s + " → " + t).join(" | "));
    const lost = list.map(([s, keep], i) => [s, ru[i], keep]).filter(([, t, keep]) => keep.some((k) => !norm(t).includes(k) && !norm(t).includes(fmtN(k))));
    check("refusals: the serial, number, price or name in it is kept", lost.length === 0, lost.map(([s, t]) => s + " → " + t).join(" | "));
    check("refusals: in English as the server sent them", list.every(([s], i) => en[i] === s || s.startsWith("the till was switched")), list.filter(([s], i) => en[i] !== s).map(([s]) => s).join(" | "));
    // what decides the outcome is the sentence as sent
    const got = await page.evaluate(async () => { setLang("ru"); try { await api("cancel_draft", { draft_id: 99 }); } catch (e) { return { m: e.message, raw: e.raw, st: e.status, known: knownRefusal(e) }; } });
    check("refusals: e.raw stays exactly as sent, and decides", got && got.raw === "suspended sale 99 not found" && got.known === true && got.m === "Отложенная продажа №99 не найдена.", JSON.stringify(got));
    check("refusals: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("refusals on the Russian screens", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await page.evaluate(() => setLang("ru"));
    await addLine(page, "2000000000031");
    // Suspend refused: the toast
    mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").held = { draft_id: 7 };
    await page.click("#suspend");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    check("refusals ru: Suspend says in Russian which sale holds the piece", norm(await page.textContent("#toast")) === "Изделие ZZ.00.30001 уже в отложенной продаже №7.", await page.textContent("#toast"));
    delete mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").held;
    // Post refused: the box, and the same box after the language is changed
    await toPay(page); await addPay(page, "cash", "31500000"); await toReview(page);
    mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").price_uzs = 33000000;
    await page.click("#post");
    await waitOutcome(page, /33\s000\s000/);
    const t = await outcomeText(page);
    check("refusals ru: a changed price is said in Russian, with the piece and the price", t.includes("Цена изделия ZZ.00.30001 на Складе — 33 000 000 сум. Уберите изделие и добавьте его снова.") && !/Inventory|Remove/.test(t), t);
    await page.evaluate(() => setLang("en"));
    check("refusals: the box follows the language", /The price of piece ZZ\.00\.30001 is 33 000 000 so'm in Inventory\./.test(await outcomeText(page)), await outcomeText(page));
    await page.evaluate(() => setLang("ru"));
    check("refusals: and back", /Цена изделия ZZ\.00\.30001 на Складе/.test(await outcomeText(page)), await outcomeText(page));
    check("refusals ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
