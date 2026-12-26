// Reserved and Marketing: the pieces on the design page, their labels, the three filters.
//   node qa/test.js pieces
const { ok, open, unlock, count, settle, openFilters, lastF, setLangUI, PAGE, setHeld, setPieces, pieceAt, refusePiece, mayReserve } = require("../page");

const day = (n) => new Date(Date.now() + (5 + 24 * n) * 3600e3).toISOString().slice(0, 10);   // Tashkent's day
const text = (iso, months) => { const [y, m, d] = iso.split("-").map(Number); return d + " " + months.split(" ")[m - 1] + " " + y; };
const en = (iso) => text(iso, "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec");
const PRIVATE = /piece_states|can_reserve"|HS-\d|DLD-0007|Zz Pieces Client|Zz on approval|Zz photo shoot/;
const WHY = /damaged|reserved|booked|marketing|повреждено|резерв|маркетинг/i;

module.exports = async (browser) => {
  const start = async (opts, o, pass) => {
    setHeld("new"); setPieces(true, o);
    const x = await open(browser, opts); await unlock(x.page, pass);
    x.mp = async (id, v) => { await x.page.goto(PAGE + "#/model/" + id + (v ? "?v=" + v : "")); await x.page.waitForFunction((k) => S.model && S.model.id === k && S.model.data, id); await x.page.waitForSelector(".mp-stock"); };
    x.rows = () => x.page.$$eval(".piece", (ns) => ns.map((n) => n.innerText.replace(/\s*\n\s*/g, "|")));
    x.sent = () => x.log.filter((b) => b.action === "set_piece_state").map(({ action: _a, token: _t, ...b }) => b);
    x.memory = () => x.page.evaluate(() => JSON.stringify([S.list, S.recent, S.arrivals, S.model, S.cartData, S.sheetF, S.piece ? 1 : 0]));
    x.dom = () => x.page.evaluate(() => document.querySelector("#app").outerHTML + document.querySelector("#layer").innerHTML);
    x.toast = () => x.page.textContent("#toast");
    x.gone = () => x.page.waitForFunction(() => !document.querySelector("#layer .panel"));
    return x;
  };

  // ------------------------------------------------ the list of pieces and the labels
  {
    const x = await start(), { page, log, errors } = x;
    await x.mp("HD0002");
    ok((await x.rows()).join(" / ") === "HS-2 · Size 52|Reserved|until 5 Jan 2099|For Zz Pieces Client|Zz on approval|Back in stock / HS-3 · Size 53|Reserved|until 5 Jan 2099|For Zz Pieces Client|Zz on approval|Back in stock", "pieces: a reserved piece says until when, for whom and why", await x.rows());
    await x.mp("HD0001");
    ok((await x.rows()).join() === "HS-1 · Size 51|Damaged", "pieces: a damaged one has its word and no button: that is Inventory's", await x.rows());
    ok(log.filter((b) => b.action === "model").every((b) => b.piece_states === true), "pieces: staff's page asks for them");
    ok(log.filter((b) => b.action === "list" && b.filter_version === 2 && b.piece_states !== undefined).length === 0, "pieces: an ordinary list does not");
    await x.mp("HD0005");
    const one = pieceAt("HS-7");
    ok((await x.rows()).join() === "HS-7 · Size 57|In stock|Reserve|Marketing", "pieces: one in stock offers both", await x.rows());

    // Reserve
    await page.click(".piece button:has-text('Reserve')"); await page.waitForSelector(".piece-form");
    ok(await page.inputValue("#pc-until") === day(3) && await page.evaluate(() => document.activeElement.id) === "pc-until", "reserve: three days ahead filled in, the focus on it", await page.inputValue("#pc-until"));
    ok((await page.textContent(".piece-form .page-sub")) === "HS-7 · Size 57" && /whole team can read this/.test(await page.textContent(".piece-form")), "reserve: it names the piece and says who reads the note");
    await page.keyboard.press("Escape"); await x.gone();
    ok(x.sent().length === 0 && await page.evaluate(() => document.activeElement.textContent) === "Reserve", "reserve: closed with nothing typed: no question, nothing sent, the focus on its button");
    await page.click(".piece button:has-text('Reserve')"); await page.fill("#pc-note", "Zz ask"); await page.keyboard.press("Escape");
    await page.waitForSelector(".kit-dlg"); ok(/Leave without saving/.test(await page.textContent("body")), "reserve: something typed is not lost without a question");
    await page.click("button:has-text('Stay')"); await settle(page);
    ok(await page.inputValue("#pc-note") === "Zz ask", "reserve: Stay keeps it");
    await page.fill("#pc-until", day(-1)); await page.click(".piece-form footer .btn.primary"); await settle(page);
    ok((await page.textContent("#pc-until-err")) === "The date is in the past." && x.sent().length === 0, "reserve: a day gone by is refused before anything is sent", await page.textContent("#pc-until-err"));
    await page.fill("#pc-until", day(3)); ok((await page.textContent("#pc-until-err")) === "", "reserve: put right, its line goes");
    // half a date reads as none to the browser: never left out in silence
    await page.fill("#pc-until", ""); await page.focus("#pc-until"); await page.keyboard.type("12"); await page.click(".piece-form footer .btn.primary"); await settle(page);
    ok((await page.textContent("#pc-until-err")) === "That is not a date." && x.sent().length === 0, "reserve: half a date is refused", await page.textContent("#pc-until-err"));
    await page.focus("#pc-until"); await page.fill("#pc-until", "2099-01-01"); await page.fill("#pc-until", day(5));
    await page.fill("#pc-client", "XX-1"); await page.click(".piece-form footer .btn.primary"); await page.waitForSelector(".piece-form .err-panel");
    ok(/No client with that reference/.test(await page.textContent(".piece-form .err-panel")) && await page.inputValue("#pc-note") === "Zz ask" && !(await page.evaluate(() => S.locked)), "reserve: a refusal is said in the panel, what was typed stays, the tool is not locked", await page.textContent(".piece-form"));
    await page.fill("#pc-client", " DLD-0002 "); await page.click(".piece-form footer .btn.primary"); await x.gone();
    ok(JSON.stringify(x.sent().at(-1)) === JSON.stringify({ piece_id: one.piece_id, from: "in_stock", since: "s0", state: "reserved", until: day(5), client: "DLD-0002", note: "Zz ask" }), "reserve: what is sent", x.sent().at(-1));
    ok((await x.toast()).startsWith("Reserved."), "reserve: said when done", await x.toast());
    await page.waitForFunction(() => /Reserved/.test(document.querySelector(".piece").innerText));
    ok((await x.rows())[0] === "HS-7 · Size 57|Reserved|until " + en(day(5)) + "|For Zz Pieces Client|Zz ask|Back in stock", "reserve: the page follows", await x.rows());
    ok((await page.textContent(".mp-stock .stock")) === "Reserved" && await page.evaluate(() => document.activeElement.textContent) === "Back in stock", "reserve: the design's word too, and the keyboard stays on the piece", await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));

    // Back in stock, then Marketing
    await page.click(".piece button:has-text('Back in stock')"); await page.waitForTimeout(400);
    ok(/HS-7/.test(await page.textContent("#layer, body")) && x.sent().length === 2, "back: asked first");
    await page.keyboard.press("Escape"); await settle(page); ok(x.sent().length === 2, "back: Cancel sends nothing");
    await page.click(".piece button:has-text('Back in stock')"); await page.waitForTimeout(400); await page.click(".kit-dlg .btn.primary");
    await page.waitForFunction(() => /In stock\s*Reserve/.test(document.querySelector(".piece").innerText.replace(/\n/g, " ")));
    ok(JSON.stringify(x.sent().at(-1)) === JSON.stringify({ piece_id: one.piece_id, from: "reserved", since: "s1", state: "in_stock" }) && one.note === null, "back: what is sent; the note and the client are off", x.sent().at(-1));
    await page.click(".piece button:has-text('Marketing')"); await page.waitForSelector(".piece-form");
    ok(await page.inputValue("#pc-until") === "" && await count(page, "#pc-client") === 0 && await page.evaluate(() => document.activeElement.id) === "pc-note", "marketing: no day filled in, no client asked");
    await page.click(".piece-form footer .btn.primary"); await settle(page);
    ok((await page.textContent("#pc-note-err")) === "Write who has it and why." && x.sent().length === 3, "marketing: who has it is asked for");
    await page.fill("#pc-note", "Zz shoot"); await page.fill("#pc-until", day(9));
    await page.dblclick(".piece-form footer .btn.primary"); await x.gone();
    ok(x.sent().length === 4 && x.sent().at(-1).state === "booked_out" && x.sent().at(-1).client === null, "marketing: pressed twice, sent once", x.sent().length);
    await page.waitForFunction(() => /Marketing/.test(document.querySelector(".piece .stock").textContent));
    ok((await x.rows())[0] === "HS-7 · Size 57|Marketing|back " + en(day(9)) + "|Zz shoot|Back in stock", "marketing: the page follows", await x.rows());

    // past its day nothing is released: it says so
    one.until = "2026-12-01"; await x.mp("HD0001"); await x.mp("HD0005");
    ok((await x.rows())[0].includes("Marketing|was until 1 Dec 2026"), "past its day the label stays and says so", await x.rows());

    // somebody else was first: the panel says it, and the page behind shows the piece as it is
    Object.assign(one, { state: "in_stock", until: null, note: null }); await x.mp("HD0001"); await x.mp("HD0005");
    await page.click(".piece button:has-text('Reserve')"); await page.waitForSelector(".piece-form");
    Object.assign(one, { state: "reserved", since: "sx", note: "Zz colleague" });
    await page.click(".piece-form footer .btn.primary"); await page.waitForSelector(".piece-form .err-panel");
    ok(/changed meanwhile/.test(await page.textContent(".piece-form .err-panel")), "a colleague was first: said so");
    await page.keyboard.press("Escape"); await x.gone();
    ok((await x.rows())[0].includes("Zz colleague"), "a colleague was first: the page shows theirs", await x.rows());
    // released and reserved again for another client meanwhile: the same state, another hold, and it is not taken off
    Object.assign(one, { since: "sy", note: "Zz second client" });
    await page.click(".piece button:has-text('Back in stock')"); await page.waitForTimeout(400); await page.click(".kit-dlg .btn.primary"); await page.waitForFunction(() => /second client/.test(document.querySelector(".piece").innerText));
    ok(one.state === "reserved" && /changed meanwhile/.test(await x.toast()), "another hold than the one seen is not released", await x.toast());
    // the question goes with the page it was asked on
    await page.click(".piece button:has-text('Back in stock')"); await page.waitForSelector(".kit-dlg"); await page.goBack(); await page.waitForFunction(() => !document.querySelector(".kit-dlg")); await x.mp("HD0005");
    ok(one.state === "reserved", "Back takes the question away, and nothing is sent");
    // the right taken away while the page is open: the panel says it, the buttons go
    await x.mp("HD0001"); await x.mp("HD0005");
    mayReserve(false); await page.click(".piece button:has-text('Back in stock')"); await page.waitForTimeout(400); await page.click(".kit-dlg .btn.primary"); await page.waitForFunction(() => !document.querySelector(".p-act"));
    ok(/cannot reserve or lend/.test(await x.toast()) && !(await page.evaluate(() => S.locked)), "the right taken away meanwhile: said, the buttons go, the tool stays open", await x.toast());
    mayReserve(true); await x.mp("HD0001"); await x.mp("HD0005");
    // saved, and the answer lost: the page shows what is true
    refusePiece("lost"); await page.click(".piece button:has-text('Back in stock')"); await page.waitForTimeout(400); await page.click(".kit-dlg .btn.primary");
    await page.waitForFunction(() => /In stock\s*Reserve/.test(document.querySelector(".piece").innerText.replace(/\n/g, " ")));
    ok((await x.toast()).startsWith("The label was not saved."), "an answer lost: the error is said and the page asked again", await x.toast());

    // Russian
    await setLangUI(page, "ru"); await page.click(".piece button:has-text('В резерв')"); await page.waitForSelector(".piece-form");
    const form = await page.innerText(".piece-form");
    ok(!/[A-Za-z]{4,}/.test(form), "the form in Russian", form.match(/[A-Za-z]{4,}/g));
    await page.fill("#pc-client", "XX"); await page.click(".piece-form footer .btn.primary"); await page.waitForSelector(".piece-form .err-panel");
    ok(/Клиента с таким номером нет/.test(await page.textContent(".err-panel")), "a refusal in Russian");
    // a lock closes the form and asks nothing
    await page.evaluate(() => lockDown()); await settle(page);
    ok(await count(page, ".piece-form") === 0 && await page.evaluate(() => S.piece === null), "a lock takes the form and what was typed");
    ok(errors.length === 0, "pieces: no script errors", errors);
    await x.ctx.close();
  }

  // ------------------------------------------------ the filters
  {
    const x = await start(), { page, log } = x;
    await page.goto(PAGE + "#/list?avail=all&q=Held"); await page.waitForSelector(".cards .card"); await openFilters(page);
    const chips = await page.$$eval(".sheet .chip", (ns) => ns.map((n) => n.textContent).filter((t) => /^(Reserved|Marketing|Damaged|Held)/.test(t)).join());
    ok(chips === "Reserved2,Marketing1,Damaged4", "filter: three choices in place of Held, each with its count", chips);
    await page.click(".sheet .chip:has-text('Damaged')"); await page.waitForTimeout(450); await page.click(".sheet footer .btn.primary"); await settle(page); await page.waitForSelector(".cards .card");
    const cards = () => page.$$eval(".cards .card", (ns) => ns.map((n) => n.of + ":" + ((n.querySelector(".stock") || {}).textContent || "")).sort().join());
    ok(lastF(log).availability === "damaged" && await cards() === "HD0001:Damaged,HD0004:Damaged,HD0005:Damaged,HD0006:Damaged", "filter: also a design with another piece in stock, and its card says why it is here", await cards());
    ok(log.filter((b) => b.action === "list" && b.filter_version === 2).at(-1).piece_states === true, "filter: the list asks as staff's page");
    ok((await page.textContent(".pills .chip")).startsWith("Damaged"), "filter: its pill");
    await page.click(".cards .card[href*='HD0005']"); await page.waitForSelector(".piece");
    ok(/Damaged/.test((await x.rows()).join()), "filter: its card opens on the colour that has the piece", await x.rows()); await page.goBack(); await page.waitForSelector(".cards .card");
    for (const [k, title, ru] of [["reserved", "Reserved", "В резерве"], ["marketing", "Marketing", "Маркетинг"], ["damaged", "Damaged", "Повреждено"]]) {
      await page.goto(PAGE + "#/list?avail=" + k); await settle(page); ok((await page.textContent("h1.page")) === title, "filter: the list's title: " + k);
      await setLangUI(page, "ru"); ok((await page.textContent("h1.page")) === ru, "filter: in Russian: " + k); await setLangUI(page, "en"); }
    // the card follows a change made on the design page
    await page.goto(PAGE + "#/list?avail=marketing"); await page.waitForSelector(".cards .card"); ok(await cards() === "HD0003:Marketing", "filter: Marketing", await cards());
    await page.click(".cards .card"); await page.waitForSelector(".piece"); await page.click(".piece button"); await page.waitForTimeout(400); await page.click(".kit-dlg .btn.primary");
    await page.waitForFunction(() => /^In stock/.test(document.querySelector(".mp-stock").innerText)); await page.goBack(); await page.waitForSelector(".cards .card");
    ok(await cards() === "HD0003:", "filter: back on the list the card no longer says Marketing", await cards());

    // client view: none of it, in the page, the address or the memory
    await page.goto(PAGE + "#/list?avail=reserved"); await page.waitForSelector(".cards .card");
    await page.evaluate(() => setClient(true)); await settle(page); await page.waitForTimeout(300);
    ok(!WHY.test(await x.dom()) && !/avail=/.test(page.url()) && lastF(log).availability !== "reserved", "client: a list of the reserved does not become the client's", [page.url(), lastF(log)]);
    const from = log.length;
    await page.goto(PAGE + "#/list?avail=damaged"); await settle(page); ok(lastF(log).availability !== "damaged" && !WHY.test(await x.dom()), "client: nor by its address");
    await openFilters(page); ok(!WHY.test(await x.dom()), "client: the filters do not name them"); await page.click(".sheet header .btn"); await settle(page);
    await x.mp("HD0002");
    ok(await count(page, ".mp-pieces") === 0 && !PRIVATE.test(await x.dom()) && !PRIVATE.test(await x.memory()) && !WHY.test(await x.dom()), "client: the design page has no pieces, no button, nothing in memory", (await x.memory()).match(PRIVATE));
    ok(log.slice(from).every((b) => !("piece_states" in b)), "client: nothing asked in client view asks for them");
    await page.evaluate(() => setClient(false)); await page.waitForSelector(".piece");
    ok((await x.rows()).length === 2, "client view left: the pieces come back by themselves");
    // turned on over a page that has them, with the form open
    await x.mp("HD0005"); await page.click(".piece button:has-text('Reserve')"); await page.fill("#pc-note", "Zz ask"); await page.evaluate(() => setClient(true)); await settle(page);
    ok(!PRIVATE.test(await x.memory()) && !PRIVATE.test(await x.dom()) && await count(page, ".piece-form") === 0 && await page.evaluate(() => S.piece === null), "client: turned on over an open form: it is gone, and nothing is kept");
    await page.reload(); await page.waitForFunction(() => S.ref); await page.evaluate(() => setClient(false)); await page.waitForSelector(".piece");
    ok(true, "client view kept over a reload, then left: the pieces are asked for");
    ok(x.errors.length === 0, "filters: no script errors", x.errors);
    await x.ctx.close();
  }

  // ------------------------------------------------ who may, many pieces, a phone, a service from before
  {
    const x = await start({}, { can: false, many: 8 }, "5678"); await x.mp("HD0002");
    ok(await count(x.page, ".p-act") === 0 && (await x.rows())[0].includes("For DLD-0007") && !/Zz Pieces Client/.test(await x.dom()), "without the right: the labels and no button; without client access: the reference, not the name", await x.rows());
    await x.mp("HD0005"); ok(await count(x.page, ".piece") === 6 && (await x.page.textContent("#pieces-all")) === "Show all 8 pieces", "many pieces: six, and a button for the rest");
    await x.page.click("#pieces-all"); ok(await count(x.page, ".piece") === 8 && await count(x.page, "#pieces-all") === 0, "many pieces: all of them");
    await x.ctx.close();
  }
  {
    const x = await start({ viewport: { width: 390, height: 844 }, touch: true, mobile: true }), { page } = x; await x.mp("HD0005");
    const small = await page.$$eval(".piece button", (ns) => ns.filter((n) => n.getBoundingClientRect().height < 44 || n.getBoundingClientRect().width < 44).length);
    ok(small === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "phone: 44 px to tap, nothing sideways");
    await page.click(".piece button:has-text('Reserve')"); await page.waitForSelector(".piece-form");
    ok(await page.$$eval(".piece-form input, .piece-form textarea", (ns) => ns.every((n) => parseFloat(getComputedStyle(n).fontSize) >= 16 && n.getBoundingClientRect().height >= 44)), "phone: the fields are not zoomed in on");
    await page.goBack(); await x.gone(); ok(/model/.test(page.url()), "phone: Back closes the form and stays on the design");
    await x.ctx.close();
  }
  {
    setHeld("new"); setPieces(false);
    const { ctx, page, log } = await open(browser); await unlock(page);
    await page.goto(PAGE + "#/model/HD0002"); await page.waitForSelector(".mp-stock"); await page.goto(PAGE + "#/list?avail=reserved"); await settle(page); await openFilters(page);
    ok(/Held \(/.test(await page.textContent(".sheet")) && lastF(log).availability === "boutique" && log.every((b) => !("piece_states" in b)), "a service from before: Held as it was, and never asked what it does not know");
    await ctx.close();
  }
  setPieces(false); setHeld(false);

  // ------------------------------------------------ "Sell this": a link to the Cash Registry (26 Dec 2026)
  {
    const x = await start({}, { sell: true, many: 2 }), { page, errors } = x;
    await x.mp("HD0005");
    const rows = await x.rows(), links = () => page.$$eval(".piece a.btn", (ns) => ns.map((n) => [n.textContent, n.getAttribute("href"), n.getAttribute("aria-label")]));
    const got = await links();
    ok(rows.length === 2 && rows.every((r) => /In stock\|Sell this\|Reserve\|Marketing$/.test(r)), "sell: before Reserve and Marketing on each piece in stock", rows);
    ok(got.every(([, href, name], i) => { const serial = rows[i].split(" ")[0]; return href.endsWith("registry/#/sell/" + serial) && name === "Sell this: " + serial; }), "sell: each opens the till with its own serial", got);
    await setLangUI(page, "ru"); ok((await links()).every(([t]) => t === "Продать"), "sell: in Russian", await links()); await setLangUI(page, "en");
    await x.mp("HD0002"); ok(!(await links()).length, "sell: not on a reserved piece", await x.rows());
    await x.mp("HD0001"); ok(!(await links()).length, "sell: not on a damaged one", await x.rows());
    await x.mp("HD0005"); await page.evaluate(() => setClient(true)); await settle(page);
    ok(!/#\/sell|Sell this/.test(await x.dom()) && !/can_sell/.test(await x.memory()), "sell: client view has no button, no link and does not know the right");
    ok(!errors.length, "sell: no script errors", errors); await x.ctx.close();
  }
  for (const [o, want, name] of [[{ sell: true, can: false }, "Sell this", "with the right to sell alone: only that button"], [{ sell: false }, "Reserve|Marketing", "without the right: no button"], [{}, "Reserve|Marketing", "a service from before says nothing of it: no button"]]) {
    const x = await start({}, o); await x.mp("HD0005");
    ok((await x.rows())[0].split("|").slice(2).join("|") === want, "sell: " + name, await x.rows()); await x.ctx.close();
  }
};
