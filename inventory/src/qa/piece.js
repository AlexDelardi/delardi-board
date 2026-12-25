// The piece page (#/piece/<id>): its tabs, state changes, transfers, Arrived, Back, and the links to other tools.
// One of the files qa/test.js runs; alone:  node qa/test.js piece
const { mock, ROOT, check, norm, CF, yes, no, cfInfo, rowsAre, money, setup, login, handedOver, settled, rowCount,
  colText, noHScroll, chooseLang, pageFits, toList, back, shot, WORDS, pieceOf, openId, actionLabels, trainOn,
  trainId, callsOf, confirmYes } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------------------ the piece page
  const setCalls = () => mock.calls.filter((c) => c.action === "set_state");
  const onPage1 = (p) => mock.expectList({}).rows.some((r) => r.piece_id === p.piece_id);
  const stateIn = (page) => page.$eval("#piece-page .pc-state .state", (n) => n.textContent.trim());
  await run("piece page: layout, history, links", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const first = await page.$eval("#rows tr.prow", (n) => n.getAttribute("data-id"));
    await page.click("#rows tr.prow");
    await page.waitForSelector("#piece-page #pc-title");
    const fp = mock.pieces.find((p) => p.piece_id === first);
    check("page: a row click opens the piece's page, no side panel", await page.evaluate((id) => location.hash === "#/piece/" + id && !document.querySelector(".panel-wrap, .panel-scrim") && !document.querySelector("#rows"), first));
    const w = await page.$eval("#piece-page", (n) => [Math.round(n.getBoundingClientRect().width), document.querySelector("#main").clientWidth]);
    check("page: full width of the screen (1024 less the margins)", w[0] === w[1] - 48, String(w));
    check("page: the title is the design's name, brand · reference small under it", norm(await page.textContent("#pc-title")) === fp.model_name && norm(await page.textContent("#pc-sub")) === fp.brand + " · " + fp.article
      && await page.$eval("#pc-sub", (n) => getComputedStyle(n).fontSize === "13px" && n.getBoundingClientRect().top >= document.querySelector("#pc-title").getBoundingClientRect().bottom - 1), norm(await page.textContent("#piece-page .pc-name")));
    check("page: the title is the page's h1, Palatino, not bold", await page.$eval("#pc-title", (n) => n.tagName === "H1" && /Palatino/.test(getComputedStyle(n).fontFamily) && Number(getComputedStyle(n).fontWeight) < 600));
    check("page: state tag and since date", await stateIn(page) === WORDS[fp.state] &&
      /^since \d{1,2} [A-Z][a-z]{2} 2026$/.test(norm(await page.textContent("#piece-page .pc-state .since"))), norm(await page.textContent("#piece-page .pc-state")));
    const facts = norm(await page.textContent("#pc-facts"));
    check("page: facts have serial, barcode, reference and price", facts.includes(fp.serial) && facts.includes(fp.barcode) &&
      facts.includes(fp.article) && facts.includes(money(fp.price_uzs) + " so'm"), facts);
    check("page: facts have collection, category word, metal, stones, first seen", /Collection\s*\S/.test(facts) && /Category\s*(Ring|Watch|Necklace|Earrings|Bracelet|Strap|Clasp|Bracelet element|Cufflinks)/.test(facts) &&
      /Metal\s*White gold/.test(facts) && /Stones/.test(facts) && /First seen\s*\d{1,2} [A-Z][a-z]{2} 2026/.test(facts), facts);
    // an unpriced piece
    const un = pieceOf("in_stock", (p) => p.price_uzs === null);
    await openId(page, un.piece_id);
    check("page: an unpriced piece says No price yet, as the list does", /Price\s*No price yet/.test(norm(await page.textContent("#pc-facts"))));
    // a sold piece: history newest first, ticket links, sales
    const sp = pieceOf("sold");
    await openId(page, sp.piece_id);
    const hist = await page.$$eval("#pc-history li", (ns) => ns.map((n) => n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim()));
    check("history: events newest first (Sold, then First load)", hist.length === 2 && /Sold/.test(hist[0]) && /First load/.test(hist[1]), hist.join(" || "));
    check("history: from → to, actor, date and time", /In stock → Sold/.test(hist[0]) && /Stock Manager/.test(hist[1]) && /\d{1,2} [A-Z][a-z]{2} 2026,? \d{2}:\d{2}/.test(hist[0]), hist[0]);
    const link = await page.$eval("#pc-history li a", (a) => ({ href: a.getAttribute("href"), text: a.textContent.trim() }));
    const tid = "30000000-0000-4000-8000-0000000000" + sp.serial.slice(-2);
    check("history: a sold piece links to ../registry/#/ticket/<id>", link.href === "../registry/#/ticket/" + tid && link.text === "Ticket D-0000" + sp.serial.slice(-2), JSON.stringify(link));
    const sales = await page.$$eval("#pc-sales li", (ns) => ns.map((n) => ({ t: n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim(), href: n.querySelector("a") && n.querySelector("a").getAttribute("href"), tags: [...n.querySelectorAll(".tag")].map((x) => x.textContent.trim()) })));
    check("sales: ticket link, date, net so'm, source", sales.length === 2 && sales[0].href === "../registry/#/ticket/" + tid && /Till/.test(sales[0].t) &&
      sales[0].t.includes(money(sp.price_uzs) + " so'm") && /\d{1,2} [A-Z][a-z]{2} 2026/.test(sales[0].t), JSON.stringify(sales[0]));
    check("sales: a void ticket carries a Void tag, training source", sales[1].tags.includes("Void") && /Training/.test(sales[1].t) && !sales[0].tags.includes("Void"), JSON.stringify(sales[1]));
    // Who bought it: every client purchase of this design, newest first, as in the Catalogue
    const bl = await page.$$eval("#pc-buyer-list li", (ns) => ns.map((n) => ({ t: n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim(), cls: n.className,
      client: n.querySelector("a.b-client") && n.querySelector("a.b-client").getAttribute("href"), ticket: n.querySelector("a.ev-ticket") && n.querySelector("a.ev-ticket").getAttribute("href") })));
    check("buyers: a section with the count across the design", /Sold 7 times/.test(norm(await page.textContent("#pc-buyers"))) && /this design, all colours/.test(norm(await page.textContent("#pc-buyers"))), norm(await page.textContent("#pc-buyers")));
    check("buyers: five shown first, newest first, the return on its own line", bl.length === 5 && /Return/.test(bl[0].t) && /Zz Test Client One/.test(bl[1].t) && /Zz Test Owner Family/.test(bl[2].t), JSON.stringify(bl.map((x) => x.t)));
    check("buyers: the client opens in CRM, the ticket in the Registry", bl[1].client === "../crm/#CL-T-1" && bl[1].ticket === "../registry/#/ticket/40000000-0000-4000-8000-000000000001", JSON.stringify(bl[1]));
    check("buyers: the line for this very piece is marked, with size, serial and seller", /mine/.test(bl[1].cls) && /This piece/.test(bl[1].t) && /size 54/.test(bl[1].t) && bl[1].t.includes(sp.serial) && /Seller A\./.test(bl[1].t), bl[1].t);
    check("buyers: a related party and a quantity are marked", /Related party/.test(bl[2].t) && /2 pcs/.test(bl[2].t), bl[2].t);
    await page.click("#pc-buyers-more");
    check("buyers: Show all lists every line", (await page.$$("#pc-buyer-list li")).length === 7);
    // Codex (PR #11): a refund line is labelled and shown negative, never as another sale
    const rfp = mock.pieces[3];
    await openId(page, rfp.piece_id);
    const fs2 = await page.$$eval("#pc-sales li", (ns) => ns.map((n) => ({ t: n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim(), tags: [...n.querySelectorAll(".tag")].map((x) => x.textContent.trim()) })));
    check("sales: a refund line carries a Refund tag and a negative amount", fs2.length === 2 && fs2[1].tags.includes("Refund") && /[−-]12 000 000 so'm/.test(fs2[1].t)
      && !fs2[0].tags.includes("Refund") && /(^|[^−-])12 000 000 so'm/.test(fs2[0].t), JSON.stringify(fs2));
    await openId(page, mock.pieces[12].piece_id);
    check("reviews: an open review shows the import's note", norm(await page.textContent("#pc-reviews")).includes("Ticket D-000777, line 1, sold this piece, but it is missing from the sales file"), norm(await page.textContent("#pc-reviews")));
    // open reviews
    const rp = mock.pieces[0];
    await openId(page, rp.piece_id);
    const rv = norm(await page.textContent("#pc-reviews"));
    check("reviews: open review kind word and raised date", /Missing from the stock export/.test(rv) && /\d{1,2} [A-Z][a-z]{2} 2026/.test(rv), rv);
    // leaving: a page has no × and no scrim, and Escape does not leave it; Back goes to where it was opened from
    check("page: no × close button and no scrim", !(await page.$("#piece-close")) && !(await page.$(".panel-scrim")));
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("page: Escape does not leave the page", await page.evaluate((id) => location.hash === "#/piece/" + id && !!document.querySelector("#pc-title"), rp.piece_id));
    const prev = mock.pieces[12].piece_id;
    await page.click("#piece-back");
    await page.waitForFunction((i) => S.pc && S.pc.id === i && S.pc.d, prev);
    check("page: Back goes back one step (here the piece opened before)", await page.evaluate((i) => location.hash === "#/piece/" + i, prev));
    check("page: no request leaves for anything but stock-api", foreign.length === 0, foreign.join(" "));
    check("page: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Colibri format, origin and cost", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const full = mock.pieces[0], part = mock.pieces[1], bare = mock.pieces[2];
    const tabs = () => page.$$eval("#pc-tabs [role=tab]", (ns) => ns.map((n) => n.textContent.trim() + (n.getAttribute("aria-selected") === "true" ? "*" : "")));
    const facts = (sel) => page.$$eval(sel + " .pc-fact", (ns) => Object.fromEntries(ns.map((n) => [n.querySelector("dt").textContent.trim(), n.querySelector("dd").textContent.replace(/[\s  ]+/g, " ").trim()])));
    const calls = (a) => mock.calls.filter((c) => c.action === a).length;
    await openId(page, full.piece_id);
    check("tabs: Overview is selected; Colibri format and Origin & cost follow", (await tabs()).join() === "Overview*,Colibri format,Origin & cost", (await tabs()).join());
    check("tabs: nothing extra is asked for until a tab is opened", calls("origin") === 0 && calls("cost") === 0);
    await page.click("#pc-tab-colibri");
    await page.waitForSelector("#pc-colibri .pc-fact");
    let f = await facts("#pc-colibri");
    const keys = Object.keys(f);
    check("colibri: Colibri's own headings, in Colibri's order", keys[0] === "Бренд" && keys[1] === "Линия продукции" && keys[2] === "Артикул" && keys[3] === "Серийный номер"
      && keys.indexOf("Штрих Код") > keys.indexOf("Цена продажи, долл") && keys.includes("Путь для сайта"), keys.slice(0, 6).join());
    check("colibri: values as Colibri has them, zero included", f["Штрих Код"] === "6000000000017" && f["НДС"] === "0" && f["Коэф-т 1"] === "2.31" && f["Отправлять в ККМ"] === "Нет", JSON.stringify(f).slice(0, 300));
    check("colibri: a column Colibri left empty reads TBD", f["СФ номер"] === "TBD" && f["Бух-код"] === "TBD");
    check("colibri: a column we do not know yet is still shown, at the end", keys[keys.length - 1] === "Склад (старое поле)" && f["Склад (старое поле)"] === "A1", keys.slice(-2).join());
    check("colibri: says it is Colibri's data and which file", /Colibri/.test(norm(await page.textContent("#pc-colibri-note"))) && /T2 receipt export\.xlsx/.test(await page.textContent("#pc-colibri-note")));
    check("colibri: the overview blocks are not on this tab", !(await page.$("#pc-history")) && !(await page.$("#pc-actions")));
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-origin .pc-fact");
    f = await facts("#pc-origin");
    check("origin: supplier, contract, invoice, arrival", f["Supplier"] === "T2 Supplier SpA" && f["Contract"] === "No. T2-01" && f["Supplier invoice"] === "INV-77"
      && /1 Oct 2026/.test(f["Invoice date"]) && /14 Oct 2026/.test(f["Arrival date"]) && f["Currency"] === "EUR", JSON.stringify(f));
    check("origin: unknown values read TBD", f["Customs declaration"] === "TBD" && f["ИКПУ"] === "TBD" && f["HS code"] === "7113190000", JSON.stringify(f));
    const codes = await page.$$eval("#pc-codes li", (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    check("origin: codes with their kind; a retired one is marked", codes.length === 2 && /6000000000017/.test(codes[0]) && /Colibri barcode/.test(codes[0]) && !/Retired/.test(codes[0])
      && /ERA-OLD-1/.test(codes[1]) && /Era barcode/.test(codes[1]) && /Retired/.test(codes[1]), codes.join(" | "));
    f = await facts("#pc-cost");
    const net = Math.round(full.price_uzs / 1.12);
    check("cost: invoice price with its currency, the landed-cost parts and landed cost", f["Invoice price"] === "743.11 EUR" && f["Invoice value"] === "6 500 000 so'm"
      && f["VAT paid at customs"] === "130 000 so'm" && f["Landed cost"] === "6 665 000 so'm", JSON.stringify(f));
    check("cost: shelf price, price without VAT and the estimated margin", f["Shelf price"] === money(full.price_uzs) + " so'm" && f["Price without VAT (12%)"] === money(net) + " so'm"
      && f["Estimated margin"].startsWith(money(net - 6665000).replace("-", "\u2212") + " so'm") && /%/.test(f["Estimated margin"]), JSON.stringify(f));
    check("cost: says the cost is estimated", (await page.$eval("#pc-cost-quality", (n) => n.textContent.trim())) === "Estimated");
    check("tabs: each block is asked for once", calls("origin") === 1 && calls("cost") === 1, calls("origin") + "/" + calls("cost"));
    await page.click("#pc-tab-overview");
    check("tabs: back on Overview the history is there again", !!(await page.$("#pc-history")) && !(await page.$("#pc-origin")));
    // a piece with a Colibri record only
    await openId(page, part.piece_id);
    check("tabs: another piece opens on Overview", (await tabs())[0] === "Overview*");
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-origin .pc-fact");
    f = await facts("#pc-origin");
    check("origin: nothing recorded reads TBD throughout", Object.values(f).every((v) => v === "TBD") && Object.keys(f).length >= 9, JSON.stringify(f));
    check("origin: no codes reads TBD", norm(await page.textContent("#pc-codes")) === "TBD");
    f = await facts("#pc-cost");
    check("cost: unknown cost is TBD, margin too; the shelf price is still shown", f["Landed cost"] === "TBD" && f["Estimated margin"] === "TBD" && f["Invoice price"] === "TBD"
      && (await page.$eval("#pc-cost-quality", (n) => n.textContent.trim())) === "TBD", JSON.stringify(f));
    // a piece with no Colibri record
    await openId(page, bare.piece_id);
    await page.click("#pc-tab-colibri");
    await page.waitForSelector("#pc-colibri-none");
    check("colibri: no record says so and shows no columns", /No Colibri record/.test(await page.textContent("#pc-colibri-none")) && !(await page.$("#pc-colibri .pc-fact")));
    // Russian
    await page.evaluate(() => setLang("ru"));
    check("ru: tab names", (await tabs()).join() === "Обзор,Формат Colibri*,Происхождение и себестоимость", (await tabs()).join());
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-cost .pc-fact");
    f = await facts("#pc-origin");
    check("ru: origin labels and TBD", "Поставщик" in f && "Дата прихода" in f && "Код ТН ВЭД" in f && f["Поставщик"] === "TBD", Object.keys(f).join());
    f = await facts("#pc-cost");
    check("ru: cost labels", "Себестоимость с расходами" in f && "Оценочная маржа" in f && "Цена на полке" in f, Object.keys(f).join());
    await page.evaluate(() => setLang("en"));
    check("enrichment: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the cost right: no cost block, and cost is never asked for
    for (const pass of ["look", "nocrm"]) {
      const t = await setup(browser, { width: 1024, height: 768 }, { pass });
      await settled(t.page);
      await openId(t.page, full.piece_id);
      await t.page.click("#pc-tab-origin");
      await t.page.waitForSelector("#pc-origin .pc-fact");
      check("cost: hidden without the cost right (" + pass + ")", !(await t.page.$("#pc-cost")) && !/Landed|margin|6 665 000/i.test(await t.page.textContent("#piece-page"))
        && (await t.page.$eval("#pc-tab-origin", (n) => n.textContent.trim())) === "Origin");
      await t.page.click("#pc-tab-colibri");
      await t.page.waitForSelector("#pc-colibri .pc-fact");
      const ck = await t.page.$$eval("#pc-colibri .pc-fact dt", (ns) => ns.map((n) => n.textContent.trim()));
      check("colibri: purchase-price columns are not shown without the cost right (" + pass + ")", !ck.some((k) => /инвойса|Инв\. цена|Коэф|Цена в СФ/.test(k)) && ck.includes("Рек. цена, долл") && ck.includes("Штрих Код")
        && !/983\.15|875|2\.31/.test(await t.page.textContent("#pc-colibri")), ck.join());
      check("cost: never requested without the cost right (" + pass + ")", calls("cost") === 0 && calls("origin") === 1);
      const og = mock.handle({ action: "origin", token: mock.signIn(pass).token, piece_id: full.piece_id })[1];
      check("colibri: nor sent by the API (" + pass + ")", !("Инв. цена, долл" in og.colibri.data) && !("Коэф-т 1" in og.colibri.data) && "Цена продажи, долл" in og.colibri.data);
      await t.ctx.close();
    }
    // the mock refuses cost to a login without the right, as the API does
    const tk = mock.signIn("look").token;
    const refused = mock.handle({ action: "cost", token: tk, piece_id: full.piece_id });
    check("cost: the API refuses cost without the right", refused[0] === 403 && /cannot see cost/.test(refused[1].error), JSON.stringify(refused));
    // a failed load shows a notice with a way to try again
    const t = await setup(browser, { width: 1024, height: 768 });
    await settled(t.page);
    await openId(t.page, full.piece_id);
    mock.failNext = "origin";
    await t.page.click("#pc-tab-colibri");
    await t.page.waitForSelector("#pc-more-err");
    check("load failure: a notice, no columns", !(await t.page.$("#pc-colibri .pc-fact")) && /Could not load/.test(await t.page.textContent("#pc-more-err")));
    await t.page.click("#pc-more-retry");
    await t.page.waitForSelector("#pc-colibri .pc-fact");
    check("load failure: Try again loads it", !(await t.page.$("#pc-more-err")));
    await t.ctx.close();
  });

  await run("piece page: rights and hold block", async () => {
    // view only: no buttons
    let t = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(t.page);
    await openId(t.page, pieceOf("in_stock").piece_id);
    check("rights: without manage there are no change buttons", (await actionLabels(t.page)).length === 0);
    const rsv = pieceOf("reserved", (p) => p.hold_client_id === "DLD-9001");
    await openId(t.page, rsv.piece_id);
    const hold = norm(await t.page.textContent("#pc-hold"));
    check("hold: without crm the client reference is shown", hold.includes("DLD-9001") && !hold.includes("Соколова") && /1 Dec 2026/.test(hold), hold);
    await openId(t.page, pieceOf("sold").piece_id);
    const bx = norm(await t.page.textContent("#pc-buyers"));
    check("buyers: without crm only the count, no names", /Sold 7 times/.test(bx) && !/Zz Test Client One/.test(bx) && !(await t.page.$("#pc-buyer-list")), bx);
    await t.ctx.close();
    // manage, no crm: buttons yes, reference
    t = await setup(browser, { width: 1024, height: 768 }, { pass: "nocrm" });
    await settled(t.page);
    await openId(t.page, rsv.piece_id);
    check("hold: manage without crm still shows the reference", norm(await t.page.textContent("#pc-hold")).includes("DLD-9001") && (await actionLabels(t.page)).length === 1);
    await t.ctx.close();
    // manage + crm
    t = await setup(browser, { width: 1024, height: 768 });
    await settled(t.page);
    await openId(t.page, rsv.piece_id);
    const h2 = norm(await t.page.textContent("#pc-hold"));
    check("hold: with crm the client name is shown", h2.includes("Zz Соколова Мария Андреевна") && /1 Dec 2026/.test(h2), h2);
    check("rights: a reserved piece offers Back in stock only", (await actionLabels(t.page)).join() === "Back in stock", (await actionLabels(t.page)).join());
    await openId(t.page, pieceOf("in_stock").piece_id);
    check("rights: an in-stock piece offers Reserve / Marketing / Damaged", (await actionLabels(t.page)).join() === "Reserve,Marketing,Damaged", (await actionLabels(t.page)).join());
    await openId(t.page, pieceOf("in_transit").piece_id);
    check("rights: an in-transit piece offers no change", (await actionLabels(t.page)).length === 0);
    await openId(t.page, pieceOf("damaged").piece_id);
    check("hold: a damaged piece shows its note", /Clasp bent/.test(norm(await t.page.textContent("#pc-hold"))) && (await actionLabels(t.page)).join() === "Back in stock");
    const bo = pieceOf("booked_out");
    await openId(t.page, bo.piece_id);
    check("hold: a booked-out piece shows client, note", /On approval at the client's home/.test(norm(await t.page.textContent("#pc-hold"))));
    await t.ctx.close();
  });

  await run("piece page: state changes", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const piece = mock.pieces.filter((p) => p.state === "in_stock" && onPage1(p))[0];
    const cardN = async (s) => { const n = await page.$(`#totals .tot[data-state="${s}"]`); return n ? Number((await n.textContent()).match(/\d+/)[0]) : 0; };
    const before = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved"), booked_out: await cardN("booked_out") };
    await openId(page, piece.piece_id);
    // Marketing with an empty note is refused on the page
    await page.click('#pc-actions button[data-act="booked_out"]');
    await page.waitForSelector("#pc-form");
    const n0 = setCalls().length;
    await page.click("#pf-submit");
    check("book out: an empty note is refused on the page", /Write who has it and why\./.test(await page.textContent("#pf-err")) &&
      !(await page.$(CF)) && setCalls().length === n0);
    check("book out: the note field is marked invalid", await page.$eval("#pf-note", (n) => n.getAttribute("aria-invalid")) === "true");
    await page.click("#pf-cancel");
    check("form: Cancel closes the form, the page stays", !(await page.$("#pc-form")) && !!(await page.$("#piece-page")));
    // Damaged: empty note refused
    await page.click('#pc-actions button[data-act="damaged"]');
    await page.click("#pf-submit");
    check("damaged: an empty note is refused on the page", /Write what is wrong\./.test(await page.textContent("#pf-err")) && setCalls().length === n0);
    await page.click("#pf-cancel");
    // Reserve with a client and an until date
    await page.click('#pc-actions button[data-act="reserved"]');
    check("reserve: the form has client, until and note, all optional", (await page.$("#pf-client")) && (await page.$("#pf-until")) && (await page.$("#pf-note")) &&
      await page.$eval("#pf-client", (n) => n.maxLength === 20 && !n.required));
    await page.fill("#pf-client", "DLD-9001");
    await page.fill("#pf-until", "2026-12-24");
    await page.click("#pf-submit");
    const ri = await cfInfo(page);
    check("reserve: the kit's confirm, Reserve on a primary button, Cancel focused, client and until as lines", ri.n === 1 && ri.ok === "Reserve" && ri.primary && !ri.danger && ri.cancel === "Cancel" && ri.focus &&
      ri.text.includes("Client: DLD-9001") && ri.text.includes("Until: 24 Dec 2026"), JSON.stringify(ri));
    check("reserve: the list of changes: the serial, the status In stock → Reserved", rowsAre(ri, [["Serial number", "", piece.serial], ["Status", "In stock", "Reserved"]]), JSON.stringify(ri.rows));
    check("reserve: a confirm names the piece", norm(await page.textContent(".kit-confirm .kit-dlg-title")) === "Reserve " + piece.serial + "?", norm(await page.textContent(".kit-confirm .kit-dlg-title")));
    await no(page);
    check("reserve: No in the confirm sends nothing and keeps the form", setCalls().length === n0 && !!(await page.$("#pc-form")));
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-form") && /Reserved/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    const sc = setCalls().pop();
    check("reserve: set_state carries state, client and until", sc.state === "reserved" && sc.client_id === "DLD-9001" && sc.until === "2026-12-24" && sc.piece_id === piece.piece_id, JSON.stringify(sc));
    check("reserve: the page redraws from the answer (client name, until)", /Zz Соколова Мария Андреевна/.test(norm(await page.textContent("#pc-hold"))) &&
      /24 Dec 2026/.test(norm(await page.textContent("#pc-hold"))) && (await actionLabels(page)).join() === "Back in stock");
    check("reserve: the history gained a Reserved event with the actor", /In stock → Reserved/.test(norm(await page.textContent("#pc-history li"))) &&
      /Stock Manager/.test(norm(await page.textContent("#pc-history li"))));
    check("reserve: a toast says so", /Reserved/.test(await page.textContent("#toast")) && await page.$eval("#toast", (t) => t.classList.contains("show")));
    await back(page);
    await settled(page);
    check("reserve: back on the list, the row tag follows", await page.$eval(`#rows tr[data-id="${piece.piece_id}"] .state`, (n) => n.textContent.trim()) === "Reserved");
    const after = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved") };
    check("reserve: the totals follow (in stock −1, reserved +1)", after.in_stock === before.in_stock - 1 && after.reserved === before.reserved + 1, JSON.stringify([before, after]));
    await openId(page, piece.piece_id);
    // Back in stock
    await page.click('#pc-actions button[data-act="in_stock"]');
    check("back in stock: the form has an optional note only", !(await page.$("#pf-client")) && !!(await page.$("#pf-note")));
    await page.fill("#pf-note", "Client declined");
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    check("back in stock: confirm names the piece", /ZZ\.00\.\d+/.test(norm(await page.textContent(".kit-confirm .kit-dlg-title"))) && norm(await page.textContent(".kit-confirm .kit-dlg-title")).includes(piece.serial));
    await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .state").textContent) && !document.querySelector("#pc-form"));
    check("back in stock: the page is In stock again, the note went along", setCalls().pop().note === "Client declined" && (await actionLabels(page)).join() === "Reserve,Marketing,Damaged");
    // Marketing with a note, no client, no date
    await page.click('#pc-actions button[data-act="booked_out"]');
    await page.fill("#pf-note", "Showing to Zz Invented Client Two");
    await page.click("#pf-submit");
    await yes(page);
    await page.waitForFunction(() => /Marketing/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    const bc = setCalls().pop();
    check("book out: client and until are empty, the note is sent", bc.state === "booked_out" && !bc.client_id && !bc.until && bc.note === "Showing to Zz Invented Client Two", JSON.stringify(bc));
    // 409: an unknown client from the database
    await page.click('#pc-actions button[data-act="in_stock"]');
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.fill("#pf-client", "DLD-9999");
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#pf-err") && !document.querySelector("#pf-err").hidden && document.querySelector("#pf-err").textContent);
    check("409: the database sentence is shown in the form, verbatim", norm(await page.textContent("#pf-err")) === "No client with that reference.", norm(await page.textContent("#pf-err")));
    check("409 RU: «Клиента с таким номером нет.»", await page.evaluate(() => RU["No client with that reference."] === "Клиента с таким номером нет."));
    check("409: the piece stays In stock after the refusal", mock.pieces.find((p) => p.piece_id === piece.piece_id).state === "in_stock");
    // a lower-case reference that exists is accepted and stored upper-case
    await page.fill("#pf-client", "dld-9001");
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .state").textContent) && !document.querySelector("#pc-form"));
    check("lower-case client: accepted, stored upper-case", mock.pieces.find((p) => p.piece_id === piece.piece_id).hold_client_id === "DLD-9001", String(mock.pieces.find((p) => p.piece_id === piece.piece_id).hold_client_id));
    await page.click('#pc-actions button[data-act="in_stock"]');
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .state").textContent) && !document.querySelector("#pc-form"));
    // 409: the piece was sold meanwhile
    const other = mock.pieces.filter((p) => p.state === "in_stock" && onPage1(p) && p.piece_id !== piece.piece_id)[0];
    await openId(page, other.piece_id);
    await page.click('#pc-actions button[data-act="damaged"]');
    await page.fill("#pf-note", "Scratch on the case");
    mock.sellNow(other.piece_id);
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /Sold/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("409: the piece is reloaded and shows Sold, no change buttons", (await actionLabels(page)).length === 0 && !(await page.$("#pc-form")));
    check("409: the refusal sentence is on screen in the notice", norm(await page.textContent("#pc-notice .err-t")) === "state sold → damaged is not allowed", norm(await page.textContent("#pc-notice")));
    await toList(page);
    await settled(page);
    check("409: the list row follows to Sold", await page.$eval(`#rows tr[data-id="${other.piece_id}"] .state`, (n) => n.textContent.trim()) === "Sold");
    check("changes: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: 403 on set_state", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const piece = pieceOf("in_stock");
    await openId(page, piece.piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.setRight("demo", "manage", false);               // the right is taken away meanwhile
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#pf-err") && document.querySelector("#pf-err").textContent);
    check("403: the sentence is shown in the form", /Your account cannot change stock\./.test(await page.textContent("#pf-err")));
    check("403: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: in flight", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const cardN = async (s) => { const n = await page.$(`#totals .tot[data-state="${s}"]`); return n ? Number((await n.textContent()).match(/\d+/)[0]) : 0; };
    const waitSent = async (n) => { for (let k = 0; k < 40 && setCalls().length === n; k++) await page.waitForTimeout(50); };
    const pcs = mock.pieces.filter((p) => p.state === "in_stock" && onPage1(p));
    const startReserve = async (piece) => {
      await openId(page, piece.piece_id);
      await page.click('#pc-actions button[data-act="reserved"]');
      mock.delay.set_state = 600;
      const n = setCalls().length;
      await page.click("#pf-submit");
      await page.waitForSelector(CF);
      return n;
    };
    const before = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved") };
    // two quick submits: one confirm, one request
    await openId(page, pcs[0].piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.delay.set_state = 600;
    const n0 = setCalls().length;
    await page.evaluate(() => { const b = document.querySelector("#pf-submit"); b.click(); b.click(); });
    await page.waitForSelector(CF);
    check("submit: a second submit while the confirm is open opens no second confirm", (await page.$$(CF)).length === 1);
    await yes(page);
    await waitSent(n0);
    check("submit: two quick submits send one set_state", setCalls().length === n0 + 1);
    // Back in flight is ignored
    await page.click("#piece-back");
    await page.waitForTimeout(100);
    check("back: the page's Back is ignored while the request is in flight", !!(await page.$("#piece-page #pc-title")) && await page.evaluate((i) => location.hash === "#/piece/" + i, pcs[0].piece_id));
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("in flight: the answer redraws the page and the toast shows", /Reserved/.test(await page.textContent("#toast")));
    await back(page);
    await settled(page);
    check("in flight: back on the list, row and totals follow", await page.$eval(`#rows tr[data-id="${pcs[0].piece_id}"] .state`, (n) => n.textContent.trim()) === "Reserved" &&
      (await cardN("reserved")) === before.reserved + 1 && (await cardN("in_stock")) === before.in_stock - 1);
    // the page left another way (the browser's Back) while in flight: still toast and refresh
    const b2 = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved") };
    const n1 = await startReserve(pcs[1]);
    await yes(page);
    await waitSent(n1);
    await page.evaluate(() => history.back());
    await page.waitForSelector("#rows");
    await page.evaluate(() => { document.querySelector("#toast").textContent = ""; });
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#toast").textContent));
    await page.waitForFunction(() => !S.listBusy);
    check("closed in flight: the toast shows and the list refreshes", !(await page.$("#piece-page")) &&
      await page.$eval(`#rows tr[data-id="${pcs[1].piece_id}"] .state`, (n) => n.textContent.trim()) === "Reserved" &&
      (await cardN("reserved")) === b2.reserved + 1 && (await cardN("in_stock")) === b2.in_stock - 1);
    delete mock.delay.set_state;
    check("in flight: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: voided sale reason", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await openId(page, mock.pieces[1].piece_id);
    const en = norm(await page.textContent("#pc-history li"));
    check("history: a void reason reads Sale voided — <text> in English", /Sold → In stock/.test(en) && /Sale voided — Wrong size entered/.test(en) && !/void:/i.test(en), en);
    await page.evaluate(() => setLang("ru"));
    const ru = norm(await page.textContent("#pc-history li"));
    check("history: and in Russian", /Продажа аннулирована — Wrong size entered/.test(ru) && !/void/i.test(ru), ru);
    check("void reason: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await openId(page, pieceOf("in_stock").piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.waitForSelector("#pc-form");
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click()).catch(() => page.evaluate(() => lockNow()));
    await handedOver(page);
    check("lock: the piece and its form are gone from the page, the address stays", !(await page.$("#piece-page *")) && !(await page.$("#pc-form")) && !(await page.$(".panel-wrap"))
      && await page.evaluate(() => /^#\/piece\//.test(location.hash)));
    check("lock: #app is inert", await page.evaluate(() => document.querySelector("#app").inert === true && !S.pc));
    // signing in again lands on the list here (the address is put back to it)
    const relog = async () => { await login(page); await page.evaluate(() => { if (location.hash !== "#/pieces") location.hash = "#/pieces"; }); await settled(page); };
    // lock while a confirm is open: it goes as Cancel, nothing is sent
    await relog();
    await openId(page, pieceOf("in_stock").piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    const sentBefore = setCalls().length;
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    await page.evaluate(() => lockNow());
    await handedOver(page);
    await page.waitForTimeout(400);
    check("lock: an open confirm is closed as Cancel and nothing is sent", !(await page.$(CF)) && setCalls().length === sentBefore && await page.evaluate(() => S.locked));
    // a late answer after lock draws nothing
    await relog();
    await page.evaluate((id) => { openPiece(id); lockNow(); }, pieceOf("in_stock").piece_id);
    await page.waitForTimeout(400);
    check("lock: a late piece answer draws nothing", !(await page.$("#pc-title")) && !(await page.$(".panel-wrap")) && await page.evaluate(() => S.locked && document.querySelector("#app").inert));
    // a late set_state answer after lock draws nothing: lock while the request is really in flight
    await relog();
    const pc = pieceOf("in_stock");
    await openId(page, pc.piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.delay.set_state = 600;
    const sent = setCalls().length;
    await page.click("#pf-submit");
    await yes(page);
    for (let k = 0; k < 40 && setCalls().length === sent; k++) await page.waitForTimeout(50);
    check("lock: the set_state request was sent", setCalls().length === sent + 1);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(900);
    check("lock: a late set_state answer draws nothing (no page, no toast, no list)", !(await page.$(".panel-wrap")) && !(await page.$(CF)) &&
      !/Reserved/.test(await page.textContent("#toast")) && await page.evaluate(() => S.locked && S.list === null && S.pc === null && document.querySelector("#app").inert));
    delete mock.delay.set_state;
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: RU and widths", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await chooseLang(page, "ru");
    await settled(page);
    const sp = pieceOf("sold");
    await openId(page, sp.piece_id);
    const facts = norm(await page.textContent("#pc-facts"));
    check("RU: fact labels and prices in сум", /Серийный №/.test(facts) && /Штрихкод/.test(facts) && /Артикул/.test(facts) && facts.includes(money(sp.price_uzs) + " сум"), facts);
    const hist = norm(await page.textContent("#pc-history"));
    check("RU: history in Russian (reason word, state words)", /Первичная загрузка/.test(hist) && /Продано/.test(hist) && /В наличии → Продано/.test(hist), hist);
    check("RU: ticket link and Void tag", /Чек D-0000/.test(norm(await page.textContent("#pc-history li a"))) && /Аннулирован/.test(norm(await page.textContent("#pc-sales"))) &&
      /Обучение/.test(norm(await page.textContent("#pc-sales"))));
    const ins = pieceOf("in_stock");
    await openId(page, ins.piece_id);
    check("RU: the action buttons", (await actionLabels(page)).join() === "Резервировать,Маркетинг,Повреждено", (await actionLabels(page)).join());
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.fill("#pf-client", "DLD-9001");
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    check("RU: the confirm", norm(await page.textContent(".kit-confirm .kit-dlg-title")) === "Резервировать " + ins.serial + "?", norm(await page.textContent(".kit-confirm .kit-dlg-title")));
    const rui = await cfInfo(page);
    check("RU: the confirm's verb, Отмена and the list of changes in Russian", rui.ok === "Резервировать" && rui.cancel === "Отмена" &&
      rowsAre(rui, [["Серийный номер", "", ins.serial], ["Статус", "В наличии", "В резерве"]]), JSON.stringify(rui));
    await no(page);
    await page.click("#pf-cancel");
    await page.click('#pc-actions button[data-act="booked_out"]');
    await page.click("#pf-submit");
    check("RU: the empty-note refusal", /Напишите, у кого изделие и зачем\./.test(await page.textContent("#pf-err")));
    await page.evaluate(() => setLang("en"));
    await page.waitForFunction(() => document.documentElement.lang === "en");
    check("lang: switching with the page open redraws it in English", /Serial/.test(norm(await page.textContent("#pc-facts"))));
    check("RU: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const vp of [{ width: 768, height: 1024 }, { width: 500, height: 800 }]) {
    await run("piece page widths " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp);
      await settled(page);
      await chooseLang(page, "ru");
      await settled(page);
      const sp = pieceOf("sold");
      await openId(page, sp.piece_id);
      const w = await pageFits(page);
      check(`piece page ${vp.width}: the full width of the screen`, w.fits, JSON.stringify(w));
      const pageOk = () => noHScroll(page);
      check(`piece page ${vp.width}: no sideways scroll`, (await pageOk()) && await page.$eval("#piece-page", (n) => n.scrollWidth <= n.clientWidth + 1));
      const long = pieceOf("in_stock", (p) => p.model_name === mock.LONG_NAME);
      if (long) {
        await openId(page, long.piece_id);
        check(`piece page ${vp.width}: the 60-character model name does not scroll sideways`, await page.$eval("#piece-page", (n) => n.scrollWidth <= n.clientWidth + 1));
      }
      await openId(page, pieceOf("in_stock").piece_id);
      await page.click('#pc-actions button[data-act="reserved"]');
      const small = await page.evaluate(() => [...document.querySelectorAll("#piece-page button, #piece-page input, #piece-page textarea")]
        .filter((n) => { const r = n.getBoundingClientRect(); return r.width && r.height < 43.5; }).map((n) => n.id || n.className));
      check(`piece page ${vp.width}: controls are 44 px targets`, small.length === 0, small.join());
      check(`piece page ${vp.width}: no sideways scroll with the form open`, (await pageOk()) && await page.$eval("#piece-page", (n) => n.scrollWidth <= n.clientWidth + 1));
      check(`piece page ${vp.width}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // ------------------------------------------------- the piece page (Wave 3 slice 3)
  await run("piece page: address, Back, refresh, focus", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const focusedPiece = () => page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-piece"));
    // a filter and a scroll on the list
    const h0 = await page.evaluate(() => location.hash);    // the list's address ("" or #/pieces)
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.filters.brand === "Zz Jeweller" && !S.listBusy);
    const n = await rowCount(page);
    const pick = Math.min(12, n);
    const pid = await page.$eval(`#rows tr.prow:nth-child(${pick})`, (r) => r.getAttribute("data-piece"));
    await page.$eval(`#rows tr.prow:nth-child(${pick})`, (r) => r.scrollIntoView({ block: "center" }));
    const y0 = await page.evaluate(() => Math.round(window.scrollY));
    check("setup: the list is scrolled", y0 > 100 && n >= 12, y0 + " / " + n);
    await page.click(`#rows tr.prow:nth-child(${pick}) td.c-piece`);
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, pid);
    check("open: the address is #/piece/<id>", await page.evaluate((i) => location.hash === "#/piece/" + encodeURIComponent(i), pid));
    check("open: the page starts at the top, its heading focused", await page.evaluate(() => window.scrollY === 0 && document.activeElement === document.querySelector("#pc-title")));
    const bb = await page.$eval("#piece-back", (b) => ({ t: b.textContent.trim(), h: b.getBoundingClientRect().height, top: b.getBoundingClientRect().top }));
    check("page: a Back button at the top, 44 px", bb.t === "←Back" && bb.h >= 44 && bb.top < 200, JSON.stringify(bb));
    check("page: no tab is marked current on a piece's page", !(await page.$(".kit-tabs .kit-tab[aria-current=page]")));
    // Back (the button): the list as it was
    await back(page);
    await settled(page);
    const st = await page.evaluate(() => ({ hash: location.hash, brand: S.filters.brand, sel: document.querySelector("#f-brand").value, y: Math.round(window.scrollY) }));
    check("back: the list with its filter", st.hash === h0 && st.brand === "Zz Jeweller" && st.sel === "Zz Jeweller", JSON.stringify(st));
    check("back: the list's scroll is back", Math.abs(st.y - y0) <= 2, st.y + " vs " + y0);
    check("back: the row that was opened has the focus, also after the list's reload", (await focusedPiece()) === pid, await focusedPiece());
    // the browser's Back does the same
    await page.keyboard.press("Enter");
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, pid);
    await page.goBack();
    await page.waitForSelector("#rows tr.prow");
    await settled(page);
    const st2 = await page.evaluate(() => ({ hash: location.hash, brand: S.filters.brand, y: Math.round(window.scrollY) }));
    check("browser back: the list with its filter and scroll", st2.hash === h0 && st2.brand === "Zz Jeweller" && Math.abs(st2.y - y0) <= 2, JSON.stringify(st2) + " " + y0);
    check("browser back: the row has the focus", (await focusedPiece()) === pid, await focusedPiece());
    // Forward comes back to the page
    await page.goForward();
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, pid);
    check("browser forward: the piece's page again", await page.evaluate((i) => location.hash === "#/piece/" + i, pid));
    // a refresh opens the same piece; Back then goes to the list
    await page.reload();
    await page.waitForFunction((i) => typeof S !== "undefined" && S.pc && S.pc.d && S.pc.id === i && document.querySelector("#pc-title"), pid);
    check("refresh: the same piece's page", await page.evaluate((i) => location.hash === "#/piece/" + i && !document.querySelector("#rows"), pid));
    await back(page);
    await settled(page);
    check("refresh, then Back: the list (#/pieces)", await page.evaluate(() => location.hash === "#/pieces") && (await rowCount(page)) > 0);
    // an unknown piece, and an address that is no piece at all
    const missing = "00000000-0000-4000-8000-999999999999";
    await page.evaluate((m) => { location.hash = "#/piece/" + m; }, missing);
    // #pc-heading is there while the answer is on its way too ("Piece", "Loading…"): the answer itself is waited for
    await page.waitForFunction((m) => S.pc && S.pc.id === m && S.pc.missing && document.querySelector("#pc-heading"), missing);
    check("unknown: «This piece was not found.» with Back, nothing else", norm(await page.textContent("#pc-heading")) === "This piece was not found." && !!(await page.$("#piece-back"))
      && !(await page.$("#pc-facts")) && !(await page.$("#pc-editor-switch")) && !(await page.$("#piece-page [role=alert]")));
    check("unknown: the heading has the focus", await page.evaluate(() => document.activeElement === document.querySelector("#pc-heading")));
    const pc0 = mock.calls.filter((c) => c.action === "piece").length;
    await page.evaluate(() => { location.hash = "#/piece/zz1"; });
    await page.waitForFunction(() => S.pc && S.pc.id === "zz1" && document.querySelector("#pc-heading"));
    check("not a piece reference: not found, and nothing is asked", norm(await page.textContent("#pc-heading")) === "This piece was not found." && mock.calls.filter((c) => c.action === "piece").length === pc0);
    await chooseLang(page, "ru");
    check("unknown RU: «Изделие не найдено.», «Назад»", norm(await page.textContent("#pc-heading")) === "Изделие не найдено." && norm(await page.textContent("#piece-back")) === "←Назад");
    await back(page);
    check("unknown, Back: the screen before (here the unknown piece's page)", await page.evaluate((m) => location.hash === "#/piece/" + m || location.hash === "#/pieces", missing));
    await chooseLang(page, "en");
    check("piece page: the new strings have their Russian pairs", await page.evaluate(() => RU["Back"] === "Назад" && RU["This piece was not found."] === "Изделие не найдено."));
    check("piece page: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: a link, Colibri and the layouts", async () => {
    const sp = pieceOf("sold");
    // opened from a sent link: the piece, and Back goes to the list
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/piece/" + sp.piece_id });
    await page.waitForFunction((i) => typeof S !== "undefined" && S.pc && S.pc.d && S.pc.id === i, sp.piece_id);
    check("link: #/piece/<id> opens that piece", norm(await page.textContent("#pc-title")) === sp.model_name && norm(await page.textContent("#pc-sub")) === sp.brand + " · " + sp.article);
    // 1280: two columns, the history to the right of the facts
    const cols = async () => page.evaluate(() => { const m = document.querySelector(".pc-main").getBoundingClientRect(), s = document.querySelector(".pc-side").getBoundingClientRect();
      return { side: s.left > m.right - 1 && Math.abs(s.top - m.top) < 2, below: s.top >= m.bottom - 1, m: Math.round(m.width), s: Math.round(s.width) }; });
    let c = await cols();
    check("1280: two columns (the piece, then its history, sales and buyers to the right)", c.side && !!(await page.$(".pc-side #pc-history")) && !!(await page.$(".pc-main #pc-facts")), JSON.stringify(c));
    check("1280: the page is the screen's width up to 1200 px", (await pageFits(page)).fits, JSON.stringify(await pageFits(page)));
    await back(page);
    await settled(page);
    check("link, Back: the list", await page.evaluate(() => location.hash === "#/pieces") && (await rowCount(page)) === 50);
    // from the Colibri differences: Back comes back to them, the piece's button focused
    await page.click("#tab-colibri");
    await page.waitForSelector("#df-rows .rv-piece");
    const did = await page.$eval("#df-rows tr.drow:nth-child(2) .rv-piece", (b) => b.getAttribute("data-piece"));
    await page.click("#df-rows tr.drow:nth-child(2) .rv-piece");
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, did);
    check("colibri: the serial opens the piece's page", await page.evaluate((i) => location.hash === "#/piece/" + i, did));
    await back(page);
    await page.waitForSelector("#df-rows");
    await page.waitForTimeout(300);
    check("colibri: Back comes back to the differences, the piece's button focused", await page.evaluate((i) => location.hash === "#/colibri" && document.activeElement && document.activeElement.getAttribute("data-piece") === i, did));
    check("link and colibri: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // iPad 1024 × 768 and a phone 390 × 844, in Russian
    for (const vp of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
      ({ ctx, page, errors } = await setup(browser, vp, vp.width < 600 ? { touch: true } : {}));
      await settled(page);
      await chooseLang(page, "ru");
      await settled(page);
      await openId(page, sp.piece_id);
      c = await cols();
      const L = "piece page " + vp.width + " RU";
      if (vp.width >= 1024) check(L + ": two columns", c.side, JSON.stringify(c));
      else check(L + ": one column, the history under the facts", c.below, JSON.stringify(c));
      check(L + ": full width, no sideways scroll", (await pageFits(page)).fits && await noHScroll(page), JSON.stringify(await pageFits(page)));
      const small = await page.evaluate(() => [...document.querySelectorAll("#piece-page button, #piece-page [role=tab], #piece-page a.ev-ticket")]
        .filter((n) => n.matches("button, [role=tab]") && n.getClientRects().length && n.getBoundingClientRect().height < 43.5).map((n) => n.id || n.className));
      check(L + ": everything to tap is 44 px", small.length === 0, small.join());
      check(L + ": Назад and the Russian facts", norm(await page.textContent("#piece-back")) === "←Назад" && /Серийный №/.test(await page.textContent("#pc-facts")));
      check(L + ": the heading is focused on opening", await page.evaluate(() => document.activeElement === document.querySelector("#pc-title")));
      await back(page);
      await settled(page);
      check(L + ": Back to the list", await page.evaluate(() => /^(#\/pieces)?$/.test(location.hash)));
      check(L + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("piece page: each page's own opener, typed address, slow load", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const pieceOn = (i) => page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i && document.querySelector("#pc-title"), i);
    // list → A → Review → B → Back (to Review) → the browser's Back (to A) → A's Back: one step back, to the list
    const h0 = await page.evaluate(() => location.hash);
    const a = await page.$eval("#rows tr.prow:nth-child(3)", (r) => r.getAttribute("data-piece"));
    await page.click("#rows tr.prow:nth-child(3) td.c-piece");
    await pieceOn(a);
    await page.click("#tab-review");
    await page.waitForSelector("#rv-rows .rv-piece");
    const b = await page.$eval("#rv-rows tbody:nth-of-type(2) .rv-piece", (n) => n.getAttribute("data-piece"));
    await page.click("#rv-rows tbody:nth-of-type(2) .rv-piece");
    await pieceOn(b);
    await back(page);
    await page.waitForSelector("#rv-rows");
    check("history: B's Back goes to Review", await page.evaluate(() => location.hash === "#/review"));
    await page.goBack();
    await pieceOn(a);
    const len = await page.evaluate(() => history.length);
    await back(page);
    await settled(page);
    await page.waitForTimeout(150);
    const st = await page.evaluate(() => ({ hash: location.hash, len: history.length, f: document.activeElement && document.activeElement.getAttribute("data-piece") }));
    check("history: after the browser's Back to A, A's Back steps back to the list (no new entry), its row focused", st.hash === h0 && st.len === len && st.f === a, JSON.stringify(st) + " " + h0 + " " + len);
    await page.goForward();
    await pieceOn(a);
    check("history: Forward again: A, with its opener still in its own entry", await page.evaluate((i) => !!(history.state && history.state.pcFrom) && S.pieceFrom && S.pieceFrom.id === i, a));
    // an upper-case id is the same piece, and Back still finds its opener
    await page.evaluate(() => { history.back(); });
    await settled(page);
    const up = a.toUpperCase();
    await page.evaluate((u) => { location.hash = "#/piece/" + u; }, up);
    await pieceOn(a);
    check("upper case: #/piece/<UPPER-CASE id> opens the piece (its id lower-cased)", await page.evaluate((i) => S.pc.id === i, a));
    await back(page);
    await settled(page);
    // a typed address with something typed in Editor mode: the question; Stay keeps all, Leave goes on
    const tp = pieceOf("in_stock", (p) => p.barcode && p.size);
    await openId(page, tp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 9");
    await page.waitForTimeout(50);
    await page.evaluate(() => { location.hash = "#/review"; });
    const q = await cfInfo(page);
    check("typed address: asks the kit's question, the piece's address is back", q.title === "Leave without saving?" && await page.evaluate((i) => location.hash === "#/piece/" + i, tp.piece_id), q);
    await no(page);
    await page.waitForTimeout(100);
    check("typed address: Stay keeps the piece, Editor mode and the typing", (await page.inputValue("#pe-size")) === "Zz 9" && await page.evaluate((i) => location.hash === "#/piece/" + i && S.pc && S.pc.id === i && !document.querySelector("#rv-rows"), tp.piece_id));
    await page.evaluate(() => { location.hash = "#/review"; });
    await cfInfo(page); await yes(page);
    await page.waitForSelector("#rv-rows");
    check("typed address: Leave goes to the typed address and drops the piece", await page.evaluate(() => location.hash === "#/review" && !S.pc && !document.querySelector("#piece-page")));
    await page.evaluate(() => { S.editor = false; });
    // a slow piece: the person tabs to Back while it loads; the piece's arrival leaves the focus there
    await toList(page);
    await settled(page);
    mock.delay.piece = 700;
    const c = await page.$eval("#rows tr.prow:nth-child(4)", (r) => r.getAttribute("data-piece"));
    await page.click("#rows tr.prow:nth-child(4) td.c-piece");
    await page.waitForSelector("#pc-heading");
    check("slow load: the loading heading takes the focus first", await page.evaluate(() => document.activeElement === document.querySelector("#pc-heading")));
    check("slow load: the heading shows no focus ring", await page.evaluate(() => getComputedStyle(document.querySelector("#pc-heading")).outlineStyle === "none"));
    await page.keyboard.press("Shift+Tab");
    const moved = await page.evaluate(() => document.activeElement && document.activeElement.id);
    await pieceOn(c);
    check("slow load: tabbed back to the header during the load, the focus stays there once the piece comes", ["piece-back", "pc-editor-switch"].includes(moved) && await page.evaluate((m) => document.activeElement && document.activeElement.id === m, moved), moved);
    mock.delay.piece = 0;
    // 390: Back and the Editor switch on one row, "Piece <serial>" under them
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    const g = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect();
      const bk = r("#piece-back"), sw = r("#pc-editor-switch"), lb = r("#pc-label"), hd = r(".pc-head");
      return { row: Math.abs(bk.top - sw.top) < 2, right: Math.abs(sw.right - hd.right) < 2, below: lb.top >= bk.bottom - 1 }; });
    check("390: Back and the Editor switch share the first row (the switch at the right), the label under them", g.row && g.right && g.below, JSON.stringify(g));
    check("piece page history: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("training: transfer, receive, cancel, reserve", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await trainOn(page);
    await settled(page); await page.waitForTimeout(300);   // the training list has been asked for and drawn
    const b0 = mock.calls.length;
    await openId(page, trainId(1));
    check("training piece: asked through train_piece, no tabs, no origin or cost", callsOf("train_piece").length === 1 && !(await page.$("#pc-tabs"))
      && mock.calls.slice(b0).every((c) => c.action === "train_piece"), mock.calls.slice(b0).map((c) => c.action).join());
    check("training piece: the Store fact", /Store\s*Training store A/.test(norm(await page.textContent("#pc-facts"))), norm(await page.textContent("#pc-facts")));
    check("training piece: actions are Reserve, Marketing, Damaged, Transfer", (await actionLabels(page)).join("|") === "Reserve|Marketing|Damaged|Transfer", (await actionLabels(page)).join("|"));
    await page.click('#pc-actions button[data-act="transfer"]');
    const opts = await page.$$eval("#pf-store option", (ns) => ns.map((n) => n.value + ":" + n.textContent.trim()));
    check("transfer: only the other store can be chosen", opts.join("|") === "TRN-B:Training store B", opts.join("|"));
    await page.fill("#pf-note", "For the weekend event");
    await page.click("#pf-submit");
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("transfer: the confirmation names the piece and the store", /TRN-0001/.test(await page.textContent(CF)) && /Training store B/.test(await page.textContent(CF)));
    const tri = await cfInfo(page);
    check("transfer: the kit's confirm, Transfer's verb, the note as a line, Cancel focused", tri.title === "Send TRN-0001 to Training store B?" && tri.ok === (await page.evaluate(() => tr(ACTION_LABEL.transfer))) &&
      tri.primary && tri.focus && tri.text.includes("For the weekend event"), JSON.stringify(tri));
    check("transfer: the list of changes: the serial, the status In stock → In transfer", rowsAre(tri, [["Serial number", "", "TRN-0001"], ["Status", "In stock", "In transfer"]]), JSON.stringify(tri.rows));
    await no(page);
    check("transfer: Cancel sends nothing and keeps the form", callsOf("train_send").length === 0 && !!(await page.$("#pc-form")));
    await page.click("#pf-submit");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .state").textContent.trim() === "In transfer");
    const send = callsOf("train_send").pop();
    check("transfer: train_send with the piece, the store code and the note", send && send.piece_id === trainId(1) && send.to_store === "TRN-B" && send.note === "For the weekend event", JSON.stringify(send));
    const hold = norm(await page.textContent("#pc-hold"));
    check("transfer: the page shows from, to and the note", /From\s*Training store A/.test(hold) && /To\s*Training store B/.test(hold) && /For the weekend event/.test(hold), hold);
    check("transfer: in transfer → Receive and Cancel transfer", (await actionLabels(page)).join("|") === "Receive|Cancel transfer", (await actionLabels(page)).join("|"));
    await back(page);
    await page.waitForFunction(() => !S.listBusy && [...document.querySelectorAll("#rows tr.prow")].some((r) => /→/.test(r.querySelector("td.c-store").textContent)));
    check("transfer: the list row shows where it is going", norm(await page.$eval('#rows tr[data-id="' + trainId(1) + '"] td.c-store', (n) => n.textContent)) === "Training store A → Training store B");
    check("transfer: a totals card for In transfer", norm(await page.textContent('#totals .tot[data-state="in_transfer"]'))=== "1 in transfer");
    await openId(page, trainId(1));
    check("transfer: history says Sent with the stores", /Sent to another store/.test(norm(await page.textContent("#pc-history li"))) && /Training store A → Training store B/.test(norm(await page.textContent("#pc-history li"))), norm(await page.textContent("#pc-history li")));
    await shot(page, "t02-training-transfer");
    // receive
    await page.click('#pc-actions button[data-act="receive"]');
    await page.click("#pf-submit");
    const rci = await cfInfo(page);
    check("receive: the list of changes: the serial, the status In transfer → In stock, the store A → B", rowsAre(rci, [["Serial number", "", "TRN-0001"], ["Status", "In transfer", "In stock"], ["Store", "Training store A", "Training store B"]]), JSON.stringify(rci.rows));
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .state").textContent.trim() === "In stock");
    check("receive: train_receive, and the piece is in the other store", callsOf("train_receive").length === 1 && /Store\s*Training store B/.test(norm(await page.textContent("#pc-facts"))) && !(await page.$("#pc-hold")));
    check("receive: history says Received", /Received/.test(norm(await page.textContent("#pc-history li"))));
    // send it back and call it back
    await page.click('#pc-actions button[data-act="transfer"]');
    check("transfer back: now only store A can be chosen", (await page.$$eval("#pf-store option", (ns) => ns.map((n) => n.value))).join("|") === "TRN-A");
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .state").textContent.trim() === "In transfer");
    await page.click('#pc-actions button[data-act="cancel_transfer"]');
    await page.fill("#pf-note", "Sent by mistake");
    await page.click("#pf-submit");
    const cti = await cfInfo(page);
    check("cancel transfer: same lines, the list of changes In transfer → In stock", cti.text.includes("It goes back to stock in Training store B.") && cti.text.includes("Sent by mistake") &&
      rowsAre(cti, [["Serial number", "", "TRN-0001"], ["Status", "In transfer", "In stock"]]), JSON.stringify(cti));
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .state").textContent.trim() === "In stock");
    const cancel = callsOf("train_cancel").pop();
    check("cancel: train_cancel with the note, the piece stays where it was", cancel && cancel.note === "Sent by mistake" && /Store\s*Training store B/.test(norm(await page.textContent("#pc-facts"))));
    // received by the other store behind the page's back: the refusal is shown and the panel catches up
    await page.click('#pc-actions button[data-act="transfer"]');
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .state").textContent.trim() === "In transfer");
    mock.trainReceiveNow(trainId(1));
    await page.click('#pc-actions button[data-act="receive"]');
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#pc-notice") && document.querySelector("#piece-page .pc-state .state").textContent.trim() === "In stock");
    check("receive refused: the notice says why and the page shows the piece as it is", /not in transfer/.test(await page.textContent("#pc-notice")) && !(await page.$("#pc-form")));
    // the ordinary changes go to the training actions
    await back(page);
    await openId(page, trainId(2));
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.fill("#pf-client", "DLD-9001");
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .state").textContent.trim() === "Reserved");
    check("training reserve: train_set_state, never set_state", callsOf("train_set_state").length === 1 && callsOf("set_state").length === 0 && callsOf("piece").length === 0);
    check("training reserve: a reserved piece cannot be transferred", (await actionLabels(page)).join("|") === "Back in stock");
    check("training: the real pieces are as they were", mock.pieces.filter((x) => x.state === "in_stock").length === 30 && mock.pieces.filter((x) => x.state === "reserved").length === 5);
    // reset
    await page.$eval("#train-reset", (b) => b.click());      // the panel's scrim covers it for a pointer; a keyboard still reaches it
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("reset: asks first, and says it only touches training", /training/i.test(await page.textContent(CF)));
    const rsi = await cfInfo(page);
    check("reset: the kit's confirm, same words, Reset on a primary button, Cancel focused", rsi.title === "Reset the training data?" && rsi.ok === "Reset" && rsi.primary && rsi.focus &&
      rsi.text.includes("Every training piece goes back to how it started. Real stock is not touched."), JSON.stringify(rsi));
    await no(page);
    check("reset: Cancel sends nothing", callsOf("train_reset").length === 0);
    await page.$eval("#train-reset", (b) => b.click());
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#piece-page") && !S.listBusy && document.querySelectorAll('#totals .tot').length === 1);
    check("reset: train_reset, page closed, twelve pieces in stock again", callsOf("train_reset").length === 1 && norm(await page.textContent("#totals")).includes("12 in stock")
      && mock.trainPieces.every((x) => x.state === "in_stock"));
    check("training actions: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- Arrived: a piece in transit is in the boutique
  await run("piece page: Arrived", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const transit = mock.pieces.filter((q) => q.state === "in_transit");
    const tq = transit[0], tp = transit[1];
    Object.assign(tp, { serial: "T-000123", serial_pending: true });
    const arriveCalls = () => mock.calls.filter((c) => c.action === "arrive");
    // the list: "No serial yet", and the temporary number still finds it
    await page.fill("#f-q", "T-000123");
    await page.waitForFunction(() => S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 1 && /T-000123/.test(JSON.stringify(S.list.rows)));
    const cell = await page.$eval("#rows tr.prow td.c-serial", (n) => ({ t: n.firstChild.textContent.trim(), title: n.querySelector(".meta").textContent }));
    check("list: a piece without its serial shows No serial yet", cell.t === "No serial yet" && cell.title === "T-000123", JSON.stringify(cell));
    await page.fill("#f-q", "");
    await settled(page);
    // a piece in transit with its serial: Arrived, apart from the other changes
    await openId(page, tq.piece_id);
    check("arrived: a piece in transit offers Arrived to the manage right", (await page.$$eval("#pc-arrive button", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Arrived" && (await actionLabels(page)).length === 0);
    await page.click('#pc-arrive button[data-act="arrive"]');
    await page.waitForSelector("#pc-form");
    check("arrived: with a serial on file the form asks for none", !(await page.$("#pf-serial")));
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    check("arrived: a confirm names the piece", norm(await page.textContent(".kit-confirm .kit-dlg-title")) === "Mark " + tq.serial + " as arrived?", norm(await page.textContent(".kit-confirm .kit-dlg-title")));
    const ai = await cfInfo(page);
    check("arrived: the kit's confirm, Arrived on a primary button, Cancel focused", ai.ok === "Arrived" && ai.primary && ai.focus, JSON.stringify(ai));
    check("arrived: the list of changes: the serial, the status In transit → In stock", rowsAre(ai, [["Serial number", "", tq.serial], ["Status", "In transit", "In stock"]]), JSON.stringify(ai.rows));
    const nA = arriveCalls().length;
    await no(page);
    check("arrived: Cancel sends nothing and keeps the form", arriveCalls().length === nA && !!(await page.$("#pc-form")));
    await page.click("#pf-submit");
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-form") && /In stock/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    const a1 = arriveCalls().pop();
    check("arrived: sent with the piece and no serial; the page is redrawn as in stock", a1 && a1.piece_id === tq.piece_id && !("serial" in a1) && !(await page.$("#pc-arrive"))
      && (await actionLabels(page)).join() === "Reserve,Marketing,Damaged", JSON.stringify(a1));
    check("arrived: its history starts with the arrival", /Arrived/.test(await page.textContent("#pc-history li:first-child")));
    // a piece without its serial: the form asks for it, refuses an empty one, says when it is taken
    await openId(page, tp.piece_id);
    check("page: the temporary number is shown as no serial yet", /No serial yet/.test(await page.textContent("#pc-facts")));
    await page.click('#pc-arrive button[data-act="arrive"]');
    await page.waitForSelector("#pf-serial");
    const n0 = arriveCalls().length;
    await page.click("#pf-submit");
    check("arrived: an empty serial is refused on the page", (await page.textContent("#pf-err")).trim() === "Enter the serial number." && arriveCalls().length === n0 && !(await page.$(CF))
      && await page.$eval("#pf-serial", (n) => n.getAttribute("aria-invalid") === "true"));
    await page.fill("#pf-serial", mock.pieces.find((q) => q.brand === tp.brand && q.state === "in_stock").serial);
    await page.click("#pf-submit");
    await page.waitForSelector(CF + " [data-kit-ok]");
    await yes(page);
    await page.waitForFunction(() => /already on another piece/.test((document.querySelector("#pf-err") || {}).textContent || ""));
    check("arrived: a serial already on file is refused in words, the form stays", (await page.textContent("#pf-err")).trim() === "This serial number is already on another piece." && !!(await page.$("#pf-serial")) && tp.state === "in_transit");
    await page.evaluate(() => setLang("ru"));
    await page.fill("#pf-serial", "");
    await page.click("#pf-submit");
    check("arrived RU: the button and the refusal", (await page.textContent("#pf-err")).trim() === "Введите серийный номер." && /Поступило/.test(await page.textContent("#pc-form h2")));
    await page.evaluate(() => setLang("en"));
    await page.fill("#pf-serial", "ZZ.ARR.55555");
    await page.click("#pf-submit");
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("arrived: the confirm names the serial entered", /ZZ\.ARR\.55555/.test(await page.textContent(CF)));
    const at = await cfInfo(page);
    check("arrived: the serial entered is a row of the list", rowsAre(at, [["Serial number", "", "ZZ.ARR.55555"], ["Status", "In transit", "In stock"]]) && at.title === "Mark ZZ.ARR.55555 as arrived?", JSON.stringify(at));
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-form") && /In stock/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("arrived: the serial is sent and shown", arriveCalls().pop().serial === "ZZ.ARR.55555" && /ZZ\.ARR\.55555/.test(await page.textContent("#pc-facts")) && !/No serial yet/.test(await page.textContent("#pc-facts")));
    // the server's message for a refusal it did not name is shown as it is
    check("arrived: the database's words map", await page.evaluate(() => arriveError("serial needed") === "Enter the serial number." && arriveError("The piece is not in transit.") === "The piece is not in transit."));
    // training: no Arrived, even on a piece the training store says is in transit
    await toList(page);
    await trainOn(page);
    mock.trainPieces[0].state = "in_transit";
    await openId(page, mock.trainPieces[0].piece_id);
    check("training: no Arrived", !(await page.$("#pc-arrive")));
    check("arrived: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the manage right: no Arrived
    const t = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(t.page);
    await openId(t.page, mock.pieces.find((q) => q.state === "in_transit").piece_id);
    check("rights: no Arrived without the manage right", !(await t.page.$("#pc-arrive")));
    const tk = mock.signIn("look").token;
    check("rights: the API refuses arrive without the manage right", mock.handle({ action: "arrive", token: tk, piece_id: mock.pieces.find((q) => q.state === "in_transit").piece_id })[0] === 403);
    await t.ctx.close();
  });

  // ------------------------------------------- the design's photo for every viewer: list thumbnail, piece page strip
  await run("photos for every viewer: list and piece page", async () => {
    const { ctx, page, errors, foreign, pics } = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(page);
    const calls = (a) => mock.calls.filter((c) => c.action === a);
    // three pieces of page 1 with a colour: one whose colour has photos, one whose design has only a main photo, one with nothing
    const page1 = mock.expectList({}).rows.map((r) => mock.pieces.find((p) => p.piece_id === r.piece_id));
    const withColour = page1.filter((p) => p.model_id && p.variant_id);
    const pA = withColour[0];
    const pB = withColour.find((p) => p.model_id !== pA.model_id);
    const pC = withColour.find((p) => p.model_id !== pA.model_id && p.model_id !== pB.model_id);
    mock.fillPhotos(pA.model_id, pA.variant_id, 2);
    mock.setMain(pB.model_id, "ZZ/" + pB.model_id + "/main-400.webp");
    for (const x of [pB, pC]) for (const y of mock.photos.filter((f) => f.model_id === x.model_id)) mock.photos.splice(mock.photos.indexOf(y), 1);
    mock.setMain(pC.model_id, null);
    await page.evaluate(() => loadList());
    await page.waitForFunction((id) => !S.listBusy && !!document.querySelector(`#rows tr[data-id="${id}"] img.thumb`), pA.piece_id);
    const cell = (id) => page.$eval(`#rows tr[data-id="${id}"] td:first-child`, (td) => {
      const i = td.querySelector(".thumb");
      return i ? { tag: i.tagName, src: i.getAttribute("src"), lazy: i.getAttribute("loading"), alt: i.getAttribute("alt"), first: td.firstElementChild.firstElementChild === i, hidden: i.getAttribute("aria-hidden") } : null;
    });
    const ownA = mock.photos.filter((x) => x.model_id === pA.model_id && x.variant_id === pA.variant_id).sort((a, b) => a.ord - b.ord);
    const a = await cell(pA.piece_id), b = await cell(pB.piece_id), c = await cell(pC.piece_id);
    check("list: the list answer carries photo_base and each row its thumb", (await page.evaluate(() => S.list.photo_base)) === mock.PHOTO_BASE
      && (await page.evaluate(() => S.list.rows.every((r) => "thumb" in r))));
    check("list: a piece whose colour has photos shows the first one's thumb under photo_base, at the start of the row", a && a.tag === "IMG" && a.first && a.src === mock.PHOTO_BASE + ownA[0].path_thumb, JSON.stringify(a));
    check("list: the thumbnail is lazy, with an empty alt", a && a.lazy === "lazy" && a.alt === "", JSON.stringify(a));
    check("list: a piece whose colour has none shows the design's main photo", b && b.tag === "IMG" && b.src === mock.PHOTO_BASE + "ZZ/" + pB.model_id + "/main-400.webp", JSON.stringify(b));
    // a file missing from the bucket: the row falls back to the placeholder (checked last on this row: it replaces the image)
    await page.$eval(`#rows tr[data-id="${pB.piece_id}"] img.thumb`, (im) => im.dispatchEvent(new Event("error")));
    check("list: a photo that does not load gives way to the placeholder", await page.$eval(`#rows tr[data-id="${pB.piece_id}"] td:first-child`, (td) => !td.querySelector("img") && !!td.querySelector("span.thumb.none")));
    check("list: a piece with no photo shows the neutral placeholder, hidden from screen readers", c && c.tag === "SPAN" && c.first && c.hidden === "true" && !c.src, JSON.stringify(c));
    check("list: every row has exactly one thumbnail or placeholder", await page.$$eval("#rows tr.prow", (rs) => rs.every((r) => r.querySelectorAll("td:first-child .thumb").length === 1)));
    check("list: the serial cell still reads only the serial", (await colText(page, 2)).every((t, i) => t === (page1[i].serial_pending ? "No serial yet" + page1[i].serial : page1[i].serial)), (await colText(page, 2)).slice(0, 3).join());
    check("list: no photo request is made for the list", calls("photos").length === 0);

    // the piece page, for a login that only sees Stock
    await openId(page, pA.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main img");
    const strip = () => page.$$eval("#pc-view-photos a", (ns) => ns.map((n) => ({ href: n.getAttribute("href"), target: n.getAttribute("target"), rel: n.getAttribute("rel"),
      main: n.classList.contains("phv-main"), src: n.querySelector("img").getAttribute("src"), lazy: n.querySelector("img").getAttribute("loading"), alt: n.querySelector("img").getAttribute("alt"),
      w: Math.round(n.querySelector("img").getBoundingClientRect().width), label: n.getAttribute("aria-label") })));
    const allA = mock.photos.filter((x) => x.model_id === pA.model_id && x.variant_id === null);
    let st = await strip();
    check("page: a viewer without Editor mode sees the photos, asked once with the existing photos action", calls("photos").length === 1 && calls("photos")[0].piece_id === pA.piece_id && !(await page.$("#pc-editor-switch")));
    check("page: the colour's photos, then the design's without a colour, the main one first",
      st.map((x) => x.src).join() === ownA.concat(allA).map((x) => mock.PHOTO_BASE + x.path_thumb).join() && st[0].main && st.slice(1).every((x) => !x.main), JSON.stringify(st.map((x) => x.src)));
    check("page: a tap opens the full picture in a new tab", st.every((x, i) => x.href === mock.PHOTO_BASE + ownA.concat(allA)[i].path_full && x.target === "_blank" && /noopener/.test(x.rel || "")), JSON.stringify(st));
    // a file missing from the bucket: a grey tile in its place (checked on the last photo, after the strip was read)
    await page.$eval("#pc-view-photos a:last-of-type img", (im) => im.dispatchEvent(new Event("error")));
    check("page: a photo that does not load gives way to a grey tile", await page.$eval("#pc-view-photos a:last-of-type", (a) => !a.querySelector("img") && !!a.querySelector("span.thumb.none")));
    check("page: the main photo is larger than the others", st.length > 1 && st.slice(1).every((x) => st[0].w > x.w * 1.5), st.map((x) => x.w).join());
    check("page: pictures are lazy with an empty alt, and each link says what it opens", st.every((x) => x.lazy === "lazy" && x.alt === "" && x.label === "Open the full photo"));
    check("page: the strip is on the overview, above the facts", await page.evaluate(() => { const v = document.querySelector("#pc-view-photos"), f = document.querySelector("#pc-facts");
      return !!(v && f && (v.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)); }));
    await page.evaluate(() => renderPiece());
    check("page: a redraw does not ask again", calls("photos").length === 1 && (await strip()).length === ownA.length + allA.length);
    check("page: the pictures come from photo_base, nothing else leaves", pics.length > 0 && foreign.length === 0, foreign.join(" "));
    // the main photo may be any of them: the design's main thumb goes first
    await toList(page);
    mock.setMain(pA.model_id, ownA[1].path_thumb);
    await openId(page, pA.piece_id);
    await page.waitForFunction((n) => document.querySelectorAll("#pc-view-photos a").length === n, ownA.length + allA.length);
    st = await strip();
    check("page: the photo whose thumb is main_thumb is shown first, the others keep their order",
      st[0].main && st[0].src === mock.PHOTO_BASE + ownA[1].path_thumb && st.slice(1).map((x) => x.src).join() === [ownA[0]].concat(ownA.slice(2), allA).map((x) => mock.PHOTO_BASE + x.path_thumb).join(), JSON.stringify(st.map((x) => x.src)));
    await toList(page);
    // no photo of the colour but a main photo of the design: that one, without a link to a full picture
    const n0 = calls("photos").length;
    await openId(page, pB.piece_id);
    await page.waitForSelector("#pc-view-photos img");
    check("page: a colour with no photo shows the design's main photo", calls("photos").length === n0 + 1
      && (await page.$eval("#pc-view-photos img", (n) => n.getAttribute("src"))) === mock.PHOTO_BASE + "ZZ/" + pB.model_id + "/main-400.webp");
    await toList(page);
    // nothing at all: the placeholder
    await openId(page, pC.piece_id);
    await page.waitForSelector("#pc-view-photos .thumb.none");
    check("page: a piece with no photo shows the placeholder, no picture", !(await page.$("#pc-view-photos img")) && /No photo/.test(await page.textContent("#pc-view-photos")));
    check("page: its words are navy-deep on the mist tile", await page.$eval("#pc-view-photos .thumb.none", (n) => getComputedStyle(n).color + getComputedStyle(n).backgroundColor) === "rgb(0, 26, 74)rgb(211, 220, 233)", await page.$eval("#pc-view-photos .thumb.none", (n) => getComputedStyle(n).color + getComputedStyle(n).backgroundColor));
    await toList(page);
    // a piece with no design colour: the placeholder, nothing asked
    const noDesign = page1.find((p) => !p.variant_id);
    const n1 = calls("photos").length;
    await openId(page, noDesign.piece_id);
    await page.waitForSelector("#pc-view-photos .thumb.none");
    check("page: a piece with no design colour shows the placeholder and asks nothing", calls("photos").length === n1);
    await toList(page);
    // Russian
    await page.evaluate(() => setLang("ru"));
    await openId(page, pA.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main");
    check("page RU: the link says Открыть фото целиком", (await page.$eval("#pc-view-photos a", (n) => n.getAttribute("aria-label"))) === "Открыть фото целиком");
    await toList(page);
    await openId(page, pC.piece_id);
    await page.waitForSelector("#pc-view-photos .thumb.none");
    check("page RU: the placeholder says Нет фото", /Нет фото/.test(await page.textContent("#pc-view-photos")));
    await toList(page);
    await page.evaluate(() => setLang("en"));
    check("photos for every viewer: the new strings have their Russian pairs", await page.evaluate(() => ["Open the full photo", "No photo"].every((w) => w in RU)));
    check("photos for every viewer: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- links from a piece's page to another tool's page (ui/back.js)
  await run("cross-tool", async () => {
    const CRM = ROOT + "crm/", REG = ROOT + "registry/";
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
    // the other tools are a blank page under the same made-up address (the tab's sessionStorage is shared with it)
    for (const u of [CRM, REG]) await page.route(u + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" }));
    const markNow = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    const sp = pieceOf("sold");
    const reopened = () => page.waitForFunction((i) => typeof S !== "undefined" && S.pc && S.pc.id === i && S.pc.d && document.querySelector("#piece-page #pc-title"), sp.piece_id);
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-buyer-list a.b-client");
    let len = await page.evaluate(() => history.length);
    const clientHref = await page.$eval("#pc-buyer-list a.b-client", (a) => a.href);
    await page.click("#pc-buyer-list a.b-client"); await page.waitForURL(clientHref);
    let mark = await markNow();
    check("cross-tool: a buyer's link opens the CRM in the same tab and writes the mark (a piece)", clientHref.startsWith(CRM + "#") && !!mark && mark.from === "inventory" && mark.thing === "piece" && mark.to === clientHref && mark.len === len + 1, JSON.stringify(mark));
    await page.goBack(); await reopened();
    check("cross-tool: Back from the CRM shows the piece again", await page.evaluate((i) => location.hash === "#/piece/" + i, sp.piece_id));
    // the same link again: the step ahead is replaced, the history is no longer, and the mark still fits what the other page will see
    await page.click("#pc-buyer-list a.b-client"); await page.waitForURL(clientHref);
    mark = await markNow();
    const there = await page.evaluate(() => [history.length, document.referrer]);
    check("cross-tool: the same link a second time: the mark fits the page it opens (history no longer than it says, the page left named)", !!mark && mark.to === clientHref && there[0] === len + 1 && there[0] <= mark.len
      && mark.ref.endsWith("#/piece/" + sp.piece_id) && (!there[1] || there[1] === mark.ref.split("#")[0]), JSON.stringify([mark, there]));
    await page.goBack(); await reopened();
    len = await page.evaluate(() => history.length);
    const tkHref = await page.$eval("#pc-history li a.ev-ticket", (a) => a.href);
    await page.click("#pc-history li a.ev-ticket"); await page.waitForURL(tkHref);
    mark = await markNow();
    check("cross-tool: a ticket's link opens the Registry and writes the mark", tkHref.startsWith(REG + "#/ticket/") && !!mark && mark.thing === "piece" && mark.to === tkHref && mark.len === len + 1, JSON.stringify(mark));
    await page.goBack(); await reopened();
    // the piece's own Back is as before: nothing links to a piece from another tool
    check("cross-tool: the piece's own Back is the normal one", norm(await page.textContent("#piece-back")) === "←Back" || norm(await page.textContent("#piece-back")) === "← Back", await page.textContent("#piece-back"));
    // Editor mode with something typed: the question first; Stay keeps the piece and writes no mark
    await page.evaluate(() => sessionStorage.removeItem("delardi_back"));
    await page.click("#pc-editor-switch"); await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 9"); await page.waitForTimeout(50);
    await page.waitForSelector("#pc-history li a.ev-ticket");
    await page.click("#pc-history li a.ev-ticket");
    const q = await cfInfo(page);
    check("cross-tool: typing in Editor mode: the link asks the kit's question", q.title === "Leave without saving?", JSON.stringify(q));
    await no(page);
    check("cross-tool: Stay keeps the piece and the typing, with no mark", (await page.inputValue("#pe-size")) === "Zz 9" && (await markNow()) === null && await page.evaluate((i) => location.hash === "#/piece/" + i, sp.piece_id));
    await page.click("#pc-history li a.ev-ticket"); await cfInfo(page); await yes(page);
    await page.waitForURL(tkHref);
    check("cross-tool: Leave follows the link with the mark", ((await markNow()) || {}).to === tkHref);
    check("cross-tool: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Arrived on Overview", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await settled(page);
    check("arrived: an upright iPad's list has no arrival column, so the piece's page must say it", !(await page.isVisible("#rows tr.prow .c-since")));
    const dated = pieceOf("in_stock", (p) => p.arrived), year = pieceOf("in_stock", (p) => !p.arrived && p.arrived_year), none = mock.pieces.find((p) => !p.arrived && !p.arrived_year);
    const arrived = (word) => page.$$eval("#pc-facts .pc-fact", (ns, w) => ns.filter((n) => n.querySelector("dt").textContent === w).map((n) => n.querySelector("dd").textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim()), word);
    const day = (d) => page.evaluate((d) => fmtDate(d), d);
    await openId(page, dated.piece_id);
    check("arrived: the date of the arrival document", (await arrived("Arrived")).join("|") === norm(await day(dated.arrived)) && /^\d{1,2} [A-Z][a-z]{2} 20\d\d$/.test((await arrived("Arrived"))[0]), (await arrived("Arrived")).join("|"));
    await openId(page, year.piece_id);
    check("arrived: a year only is said to be an estimate, with what that means", (await arrived("Arrived")).join("|") === "≈ 2025, estimatedEstimated: the year this design last arrived. This piece has no arrival document.", (await arrived("Arrived")).join("|"));
    await page.evaluate(() => setLang("ru"));
    check("arrived RU: Поступило, оценка", (await arrived("Поступило")).join("|") === "≈ 2025, оценкаОценка: год последнего поступления этой модели. У изделия нет документа поступления.", (await arrived("Поступило")).join("|"));
    await page.evaluate(() => setLang("en"));
    await openId(page, none.piece_id);
    check("arrived: nothing known is a dash", (await arrived("Arrived")).join("|") === "—", (await arrived("Arrived")).join("|"));
    await toList(page);
    await settled(page);
    await trainOn(page);
    await openId(page, trainId(1));
    check("arrived: a training piece has none (nor in its list)", (await arrived("Arrived")).length === 0 && !!(await page.$("#pc-facts")));
    check("arrived: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: the v4 look", async () => {
    const NAVY = "rgb(8, 41, 102)", SKY = "rgb(143, 168, 204)";
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await settled(page);
    // the edges, the ground and the padding of the two frames, and whether anything stands out of its frame
    const frames = () => page.evaluate(() => { const one = (s) => { const n = document.querySelector(s), c = getComputedStyle(n), r = n.getBoundingClientRect();
      return { look: [c.borderTopWidth, c.borderTopColor, c.borderRightWidth, c.borderRightColor, c.borderBottomWidth, c.borderBottomColor, c.borderLeftWidth, c.borderLeftColor, c.backgroundColor, c.paddingTop, c.paddingLeft].join("|"), out: [...n.querySelectorAll("*")].filter((k) => { const b = k.getBoundingClientRect(); return b.width > 1 && (b.left < r.left - 0.5 || b.right > r.right + 0.5); }).length }; };
      const m = one(".pc-main"), s = one(".pc-side"); return { alike: m.look === s.look, look: m.look, out: m.out + s.out, page: document.documentElement.scrollWidth <= innerWidth }; });
    const want = ["3px", NAVY, "1px", SKY, "1px", SKY, "1px", SKY, "rgb(255, 255, 255)"].join("|");
    const good = (f) => f.alike && f.look.startsWith(want) && f.out === 0 && f.page;
    // how many fields stand in each row of a form, and whether those of one row start level
    const perRow = (sel) => page.evaluate((sel) => { const f = document.querySelector(sel), rows = {}; for (const n of f.querySelectorAll(":scope > .pf-field")) { const t = Math.round(n.querySelector("input, select, textarea").getBoundingClientRect().top); rows[t] = (rows[t] || 0) + 1; } 
      const note = f.querySelector(":scope > .pf-field textarea"), foot = f.querySelector(".pc-form-foot").getBoundingClientRect().width;
      return Object.values(rows).join() + (note && Math.abs(note.getBoundingClientRect().width - foot) > 1 ? " narrow note" : ""); }, sel);
    const sizes = [[360, 740], [390, 844], [599, 900], [600, 900], [768, 1024], [1023, 768], [1024, 768], [1280, 900], [1850, 1000]];
    const ps = pieceOf("in_stock"), sp = pieceOf("sold");
    for (const l of ["en", "ru"]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.evaluate((l) => setLang(l), l);
      const bad = [], fields = [];
      const walk = async (name, forms) => { for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const f = await frames();
        if (!good(f)) bad.push(name + " " + width + " " + JSON.stringify(f));
        for (const [sel, one, two] of forms || []) { const got = await perRow(sel); if (got !== (width < 600 ? one : two)) fields.push(name + " " + sel + " " + width + ": " + got); } } };
      await openId(page, sp.piece_id); await walk("sold");
      await openId(page, ps.piece_id); await walk("piece");
      await page.click('#pc-actions [data-act="reserved"]'); await walk("reserve", [["#pc-form", "1,1,1", "2,1"]]);
      await page.click("#pf-cancel"); await page.click("#pc-editor-switch"); await page.waitForSelector("#pe-colour:not([disabled])");
      await page.selectOption("#pe-state", "reserved"); await page.waitForSelector("#pe-client");
      // the status, the client and the date, the reason in a row of its own; then the eight details in pairs
      await walk("editor", [["#pc-edit-state", "1,1,1,1", "2,1,1"], ["#pc-edit-fields", "1,1,1,1,1,1,1,1", "2,2,2,2"]]);
      check("look " + l + ": the two parts of the page have the same frame at every width, also with a form open and in Editor mode, and nothing stands out of it", bad.length === 0, bad.slice(0, 3).join(" ; "));
      check("look " + l + ": one field in a row on a phone, two from 600 px, level with each other; the note has its own row", fields.length === 0, fields.slice(0, 3).join(" ; "));
      await page.selectOption("#pe-state", ""); await page.click("#pc-editor-switch");
      // the tabs: one row on a phone, whichever is open
      const tabs = [];
      for (const width of [360, 390, 768]) for (const t of ["overview", "colibri", "origin"]) {
        await page.setViewportSize({ width, height: 844 });
        await page.click("#pc-tab-" + t);
        await page.waitForSelector({ overview: "#pc-facts", colibri: "#pc-colibri", origin: "#pc-origin" }[t]);
        // found and measured in one step: $$eval takes two, and an answer that comes between them redraws the page
        const r = await page.evaluate(() => { const ns = [...document.querySelectorAll("#pc-tabs .pc-tab")], b = ns.map((n) => n.getBoundingClientRect()); return { row: b.length === 3 && b.every((x) => x.top === b[0].top), size: b.every((x) => x.width >= 44 && x.height >= 44), in: b.every((x) => x.left >= 0 && x.right <= innerWidth), cut: ns.some((n) => n.scrollWidth > n.clientWidth) }; });
        if (!r.row || !r.size || !r.in || r.cut) tabs.push(width + " " + t + " " + JSON.stringify(r));
      }
      check("look " + l + ": the tabs stand in one row at 360, 390 and 768, each 44 px and whole", tabs.length === 0, tabs.join(" ; "));
      await page.waitForSelector("#pc-origin");
      check("look " + l + ": on the other tabs each section has the frame", (await page.$$eval(".pc-body > .frame > .h2", (ns) => ns.length)) >= 3);
      await page.click("#pc-tab-overview");
    }
    // links to a ticket or a client: 44 px, and none lies over another
    await openId(page, sp.piece_id);
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const a = await page.evaluate(() => { const b = [...document.querySelectorAll("#pc-history a, #pc-sales a, #pc-buyers a")].map((n) => n.getBoundingClientRect());
        return { n: b.length, small: b.filter((r) => r.width < 43.5 || r.height < 43.5).map((r) => r.width + "x" + r.height), over: b.filter((r, i) => b.some((q, k) => k > i && r.left < q.right && q.left < r.right && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5)).length }; });
      check("look: the links to tickets and clients are 44 px targets, none over another (" + width + ")", a.n >= 8 && a.small.length === 0 && a.over === 0, JSON.stringify(a));
    }
    check("look: headings are Palatino, not bold", await page.$$eval("#piece-page h2", (ns) => ns.length >= 3 && ns.every((n) => { const c = getComputedStyle(n); return /Palatino/.test(c.fontFamily) && c.fontSize === "21px" && Number(c.fontWeight) < 600; })));
    check("look: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
