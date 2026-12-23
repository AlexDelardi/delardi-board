// Tickets: the list, one ticket, the void.
// One of the files qa/test.js runs; alone:  node qa/test.js tickets
const { mock, PAGE_URL, API, check, norm, CF, yes, no, cfInfo, rowsAre, setup, login, handedOver, addLine, valOf,
  noHScroll, shot, openSokolova, postTap, unknownNow, readyToPost, runCheckUI } = require("./lib");

module.exports = async (run, browser) => {
  // ---------------------------------------------- wave 6, slice 6.4, part A: five faults of the live till
  // F1: every column of Tickets is whole in its box, at every width the table is drawn as a table, and the page and the
  // box have no sideways scroll. The rows carry a long client, a long piece, a long seller, a refund and every tag.
  const longTickets = () => {
    const base = mock.state.tickets.find((x) => x.ticket.ticket_no === "D-000002");
    const add = (n, o, line) => mock.state.tickets.push({ ...base, ...(o.client_name !== undefined ? { client_name: o.client_name } : {}),
      ticket: { ...base.ticket, ticket_id: "30000000-0000-4000-8000-0000000001" + String(n).padStart(2, "0"), ...o.ticket }, lines: [{ ...base.lines[0], ...line }] });
    add(1, { client_name: "Zz Вымышленная-Длиннофамильная Александра-Виктория Константиновна", ticket: { ticket_no: "D-000101", colibri_no: "C-104901", seller: "Zz Продавец Длинноимённый В." } },
      { brand_raw: "Invented Maison", item_name: "Grand Heritage Perpetual Calendar Skeleton Tourbillon Piece", net: 1245600000 });
    add(2, { client_name: "ZzНеразрывноеВымышленноеИмяБезЕдиногоПробелаВСередине", ticket: { ticket_no: "D-000102", colibri_no: null, colibri_check: null, status: "void" } },
      { brand_raw: "Invented Maison", item_name: "Unbrokenpiecenamewithoutasinglespaceinthemiddleofit", net: 24600000 });
    add(3, { client_name: "Zz Invented Buyer With A Rather Long Family Name", ticket: { ticket_no: "C-104902", source: "colibri", colibri_no: null, colibri_check: null } },
      { kind: "refund", brand_raw: "Pomellato", item_name: "Nudo Ring", net: 24600000 });
  };
  // What is wrong with the list as drawn now: cells whose text is not whole inside their own cell and the box.
  const tkFaults = (page) => page.evaluate(() => {
    const out = [], box = document.querySelector("#tk-body .tk-scroll"), b = box.getBoundingClientRect(), w = innerWidth;
    if (document.documentElement.scrollWidth > w + 1) out.push(w + ": the page scrolls sideways");
    if (box.scrollWidth > box.clientWidth) out.push(`${w}: the box scrolls sideways by ${box.scrollWidth - box.clientWidth}`);
    for (const c of box.querySelectorAll("th, td")) {
      if (c.offsetParent === null) continue;
      const r = document.createRange(); r.selectNodeContents(c);
      const t = r.getBoundingClientRect(), d = c.getBoundingClientRect(), name = c.className.replace(/tk-h |money| r\b/g, "").trim();
      if (!t.width) { out.push(`${w}: ${c.tagName} ${name} is empty`); continue; }
      if (t.right > Math.min(b.right, d.right) + 1 || t.left < Math.max(b.left, d.left) - 1) out.push(`${w}: ${c.tagName} ${name} "${c.textContent.slice(0, 20)}" is cut`);
      if (/tk-net/.test(name) && c.tagName === "TD" && r.getClientRects().length > 1) out.push(`${w}: the net is on two lines`);
    }
    return [...new Set(out)];
  });
  // ------------------------------------------------------------ tickets list
  await run("tickets list", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await page.click("a.kit-tab[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    const nos = () => page.$$eval("#screen-tickets tr.tk-row .tk-no", (ns) => ns.map((n) => n.textContent.trim()));
    let list = await nos();
    check("tickets: the last 30 days by default (no T-, not the 45-day-old one)", list.length === 4 && !list.includes("C-103900") && !list.some((x) => /^T-/.test(x)), list.join(","));
    check("tickets: the From box says 30 days back", (await valOf(page, "#tk-from")) === mock.tkDate(29) && (await valOf(page, "#tk-to")) === mock.tkDate(0),
      await valOf(page, "#tk-from"));
    const sum = norm(await page.textContent("#tk-sum"));
    check("tickets: the count and total line", /4 tickets/.test(sum) && /69 500 000/.test(sum), sum);
    const refund = norm(await page.textContent("#screen-tickets tr.tk-row:has(.tk-no:text-is('C-104230')) .tk-net"));
    check("tickets: a refund shows negative", refund === "-9 800 000", refund);
    check("tickets: table with a filled mist header and tags", await page.evaluate(() => {
      const t = document.querySelector("#screen-tickets table.tbl");
      const th = t && t.querySelector("thead th");
      const sold = t && t.querySelector("tr.tk-row .tag.act");
      return !!th && getComputedStyle(th).backgroundColor === "rgb(211, 220, 233)" && !!sold && /posted/i.test(sold.textContent);
    }));
    const d0 = norm(await page.textContent("#screen-tickets tr.tk-row >> nth=0 >> .tk-date"));
    check("tickets: dates read like 15 Nov 2026 14:05", /^\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d\d:\d\d$/.test(d0) && !/\d\.\d\d\.\d{4}/.test(d0), d0);
    const dC = norm(await page.textContent("#screen-tickets tr.tk-row:has-text('C-104233') .tk-date"));
    check("tickets: Colibri tickets show the date only (Colibri keeps no time)", /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(dC), dC);
    check("tickets: count line reads 'N tickets · net … so'm'", /^4 tickets · net 69 500 000 so'm$/.test(sum), sum);
    await page.evaluate(() => { LANG = "ru"; renderTkList(); LANG = "en"; });
    const sumRu = norm(await page.textContent("#tk-sum"));
    await page.evaluate(() => renderTkList());
    check("tickets: count line in Russian is pluralised", /^4 чека · нетто 69 500 000 сум$/.test(sumRu), sumRu);
    check("tickets: test sales offered only while training", (await page.$$eval("#tk-source option", (os) => os.map((o) => o.value))).includes("training"));
    await shot(page, "tickets-1024x768");
    await page.selectOption("#tk-source", "delardi");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 2);
    list = await nos();
    check("tickets: source 'ours' shows only D-/T-", list.length === 2 && list.every((x) => /^[DT]-/.test(x)), list.join(","));
    await page.selectOption("#tk-source", "");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 4);
    check("tickets: with the CRM right the search hint names the client", /client/i.test(await page.getAttribute("#tk-q", "placeholder")));
    await page.fill("#tk-q", "ZZ.00.11001");
    await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 1);
    list = await nos();
    check("tickets: search by serial finds the Colibri ticket", list.length === 1 && list[0] === "C-104233", list.join(","));
    await page.fill("#tk-q", "");
    await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 4);
    await page.click("#screen-tickets tr.tk-row:has(.tk-no:text-is('C-104230'))");
    await page.waitForSelector("#screen-ticket .tl-row");
    const det = norm(await page.textContent("#screen-ticket"));
    check("ticket detail: the refund line shows negative", /-9 800 000/.test(norm(await page.textContent("#screen-ticket .tl-row .tl-net"))), det);
    check("ticket detail: Colibri is read-only (no Void, no Receipt)", !(await page.$("#void")) && !(await page.$("#show-receipt")) && /read-only/i.test(det), det);
    await page.goBack();
    await page.waitForSelector("#screen-tickets tr.tk-row");
    check("tickets: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------------- void
  await run("void", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000003" });
    await page.waitForSelector("#screen-ticket .tl-row");
    check("void: our posted ticket offers Receipt and Void", !!(await page.$("#show-receipt")) && !!(await page.$("#void")));
    await page.click("#show-receipt");
    await page.waitForSelector("#screen-ticket .receipt");
    check("void: the receipt shows", /D-000001/.test(await page.textContent("#screen-ticket .receipt")));
    await page.click("#void");
    await page.waitForSelector("#void-reason");
    mock.state.calls.length = 0;
    await page.click("#void-go");
    await page.waitForSelector("#void-form .form-err");
    check("void: no reason → blocked, nothing sent", !mock.state.calls.some((c) => c.action === "void") && !(await page.$(CF)));
    await page.fill("#void-reason", "The client changed her mind at the counter.");
    await page.click("#void-go");
    const vi = await cfInfo(page);
    await shot(page, "void-confirm-1024x768");
    check("void: the kit's confirm, same words, Void this sale on a danger button, Cancel focused", vi.n === 1 && vi.title === "Void D-000001?" &&
      vi.text.includes("Its pieces go back in stock and the client's purchase is taken off the CRM record.") && vi.text.includes("Reason: The client changed her mind at the counter.") &&
      vi.ok === "Void this sale" && vi.danger && vi.cancel === "Cancel" && vi.focus, JSON.stringify(vi));
    check("void: the list of changes: the ticket, its total, the pieces back in stock", rowsAre(vi, [["Ticket", "", "D-000001"], ["Total", "", "24 600 000 so'm"], ["Back in stock", "", "1 piece"]]), JSON.stringify(vi.rows));
    await no(page);
    check("void: Cancel sends nothing and the ticket stays posted", !mock.state.calls.some((c) => c.action === "void") && !!(await page.$("#void-go")) && !(await page.$("#era-reminder")));
    // lock while the confirm is open: it goes as Cancel, nothing is sent
    await page.click("#void-go");
    await page.waitForSelector(CF);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await page.waitForTimeout(400);
    check("void: lock while the confirm is open closes it as Cancel, nothing is sent", !(await page.$(CF)) && !mock.state.calls.some((c) => c.action === "void"));
    await login(page);
    await page.waitForSelector("#screen-ticket .tl-row");
    await page.click("#void");
    await page.fill("#void-reason", "The client changed her mind at the counter.");
    await page.click("#void-go");
    // a double tap on the button that opened it does not confirm
    await page.waitForSelector(CF);
    await page.click(CF + " [data-kit-ok]");
    check("void: the confirming button does nothing in its first moments", !!(await page.$(CF)) && !mock.state.calls.some((c) => c.action === "void"));
    await yes(page);
    await page.waitForSelector("#era-reminder");
    const det = norm(await page.textContent("#screen-ticket"));
    check("void: status VOIDED", /VOIDED/.test(norm(await page.textContent("#screen-ticket .tk-status"))), det);
    check("void: the Era reminder", norm(await page.textContent("#era-reminder")) === "Cancel the fiscal receipt in Era as well.");
    check("void: the reason was sent", mock.state.calls.some((c) => c.action === "void" && c.reason === "The client changed her mind at the counter."));
    check("void: the reason is shown", /changed her mind/.test(det), det);
    check("void: no stray 'null' on the ticket", !/\bnull\b/.test(await page.evaluate(() => document.querySelector("#screen-ticket").innerText)));
    check("void: no Void button on a void ticket", !(await page.$("#void")));
    check("void: the ticket's status is a Void tag in alert", await page.evaluate(() => !!document.querySelector("#screen-ticket .tk-status .tag.alert")));
    await page.click("#screen-ticket a[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    const vr = await page.evaluate(() => {
      const r = [...document.querySelectorAll("#screen-tickets tr.tk-row")].find((x) => /D-000001/.test(x.textContent));
      const amt = r.querySelector(".tk-net"), cs = getComputedStyle(amt);
      return { tag: !!r.querySelector(".tag.alert"), line: cs.textDecorationLine, colour: cs.color };
    });
    check("tickets: a voided ticket has a Void tag and its amount struck through", vr.tag && vr.line === "line-through" && vr.colour === "rgb(91, 100, 120)", JSON.stringify(vr));
    await shot(page, "ticket-1024x768");
    check("void: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the void right there is no Void button
    const b = await setup(browser, { width: 1024, height: 768 }, { login: false, hash: "#/ticket/30000000-0000-4000-8000-000000000004" });
    await login(b.page, "rep");
    await b.page.waitForSelector("#screen-ticket .tl-row");
    check("void: no button without the void right", !(await b.page.$("#void")) && !!(await b.page.$("#show-receipt")));
    await b.ctx.close();
  });

  /* ============================================== final whole-branch review */
  // F1: the single ticket keeps its layout on the kit
  await run("ticket detail layout", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000002" });
    await page.waitForSelector("#screen-ticket .tl-row");
    const g = await page.evaluate(() => {
      const cs = (n) => getComputedStyle(n);
      const row = document.querySelector(".tl-row"), tag = document.querySelector(".tl-title .tag");
      const pay = document.querySelector(".tl-pay"), [m, a] = pay ? pay.children : [];
      const dl = document.querySelector(".tk-meta"), ol = document.querySelector(".tl-lines");
      return { row: cs(row).display, tag: cs(tag).display, tagW: tag.getBoundingClientRect().width,
        payGap: m && a ? a.getBoundingClientRect().left - m.getBoundingClientRect().right : -1, payText: pay ? pay.textContent : "",
        dl: cs(dl).display, dd: cs(dl.querySelector("dd")).marginLeft, ol: cs(ol).listStyleType,
        loading: !!document.querySelector("#screen-ticket .loading") };
    });
    check("ticket detail: .tl-row is a grid", g.row === "grid", JSON.stringify(g));
    check("ticket detail: the Refund tag is a kit tag (inline, narrower than 200 px)", /^inline/.test(g.tag) && g.tagW < 200, JSON.stringify(g));
    check("ticket detail: payments show the method and the amount apart", g.payGap >= 12 && /Cash/.test(g.payText), JSON.stringify(g));
    check("ticket detail: the facts are a grid, no default <dl> indent, no numbered list", g.dl === "grid" && g.dd === "0px" && g.ol === "none", JSON.stringify(g));
    check("ticket detail: the Loading… line is gone once the ticket shows", !g.loading, JSON.stringify(g));
    await page.goto(PAGE_URL + "#/ticket/30000000-0000-4000-8000-000000000003");
    await page.waitForSelector("#screen-ticket .tl-row");
    const acts = await page.evaluate(() => { const a = document.querySelector(".tk-actions"); const [b1, b2] = a.children;
      return { d: getComputedStyle(a).display, gap: b2.getBoundingClientRect().left - b1.getBoundingClientRect().right }; });
    check("ticket detail: Receipt and Void sit in a row with a gap", acts.d === "flex" && acts.gap >= 8, JSON.stringify(acts));
    await page.click("#void");
    await page.fill("#void-reason", "Checking the layout.");
    await page.click("#void-go");
    await page.waitForSelector(CF);
    await yes(page);
    await page.waitForSelector("#era-reminder");
    const era = await page.$eval("#era-reminder", (n) => { const c = getComputedStyle(n); return { cls: n.className, bg: c.backgroundColor, bd: c.borderTopStyle, fw: c.fontWeight }; });
    check("ticket detail: the Era reminder after a void is a .notice box in bold", /\bnotice\b/.test(era.cls) && era.bg === "rgb(238, 241, 247)" && era.bd === "solid" && Number(era.fw) >= 700, JSON.stringify(era));
    check("ticket detail: no sideways scroll", await noHScroll(page));
    await page.waitForFunction(() => !document.querySelector("#toast.show")).catch(() => {});
    await page.waitForTimeout(300);                 // the toast's fade-out
    await shot(page, "11-ticket");
    check("ticket detail: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("post right alone opens a ticket", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "poster", hash: "#/ticket/30000000-0000-4000-8000-000000000004" });
    await page.waitForSelector("#screen-ticket .tk-meta");
    const txt = norm(await page.textContent("#screen-ticket"));
    check("poster: the ticket the CRM's Ticket button points to opens (D-000002)", /D-000002/.test(txt) && !/cannot look up sales/.test(txt), txt);
    check("poster: no Tickets tab; the way out is the sale", !(await page.$('.kit-tabs a[href="#/tickets"]')) && norm(await page.textContent("#screen-ticket .aside")) === "← New sale");
    check("poster: the note shows with the Clients right", /Note Zz gift for her sister, wrapped/i.test(norm(await page.innerText("#screen-ticket .tk-meta"))));
    // the client panel's purchase opens it as well
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForSelector("#screen-sale");
    await addLine(page, "2000000000031");
    await openSokolova(page);
    check("poster: the purchase with a ticket is a link", (await page.$$("#client-card .purchase.link")).length === 1);
    check("poster: no + New client without the CRM edit right", !(await page.$("#new-client")));
    check("poster: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // neither view nor post: still refused
    const t2 = await setup(browser, { width: 1024, height: 768 }, { login: false });
    const [st] = mock.handle({ action: "ticket", token: mock.signIn("none").token, ticket_id: "30000000-0000-4000-8000-000000000004" });
    check("nobody: the ticket stays closed without view and post", st === 403);
    await t2.ctx.close();
  });

  await run("ticket notes for the Clients right only", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000004" });
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("notes: with the Clients right the note shows", /Note Zz gift for her sister, wrapped/i.test(norm(await page.innerText("#screen-ticket .tk-meta"))), norm(await page.innerText("#screen-ticket .tk-meta")));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "nocrm", hash: "#/ticket/30000000-0000-4000-8000-000000000004" }));
    const answers = [];
    page.on("response", async (r) => { if (r.url() === API) { try { answers.push(await r.text()); } catch (e) { /* ignore */ } } });
    await page.reload();
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("notes: without the Clients right no note on the page", !/Zz gift|\bnote\b/i.test(norm(await page.innerText("#screen-ticket"))));
    check("notes: and none in the service's answer", answers.some((x) => /"ticket_no":"D-000002"/.test(x)) && !answers.some((x) => /Zz gift/.test(x)), answers.length);
    check("notes: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 390 ru: the ticket number on one line", async () => {
    // screenshot c: at 390 px in Russian the number broke at its hyphen in the check band
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { mode: "live", touch: true });
    await postTap(page, "commit-abort");
    await page.evaluate(() => setLang("ru"));
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    await runCheckUI(page);
    const nos = await page.$$eval("#check-band .oc-no", (ns) => ns.map((n) => [n.textContent, getComputedStyle(n).whiteSpace, n.getClientRects().length]));
    check("u1 390 ru: every ticket number in the check band keeps to one line", nos.length >= 2 && nos.every(([t, ws, n]) => t === "D-000003" && ws === "nowrap" && n === 1), JSON.stringify(nos));
    check("u1 390 ru: no sideways scroll", await noHScroll(page));
    check("u1 390 ru: the hand-off reads in Russian", norm(await page.textContent("#check-band").catch(() => "")).length > 0 &&
      (await page.evaluate(() => go("#/review")), await page.waitForSelector("#oc-handoff"), norm(await page.textContent("#oc-handoff"))) === "Передать нерешённую продажу");
    await shot(page, "u1-check-390-ru");
    check("u1 390 ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const lang of ["en", "ru"]) {
    await run(`tickets fit ${lang}`, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      longTickets();
      await page.evaluate((l) => { setLang(l); location.hash = "#/tickets"; }, lang);
      await page.waitForFunction(() => document.querySelectorAll("#tk-list tr.tk-row").length === 7);
      const nets = (await page.$$eval("#tk-list td.tk-net", (ns) => ns.map((n) => n.textContent))).map(norm);
      check(`tickets fit ${lang}: the refund and the large sale are listed`, nets.includes("-24 600 000") && nets.includes("1 245 600 000"), nets.join());
      const bad = [];
      for (let w = 901; w < 1875; w += 25) {
        await page.setViewportSize({ width: Math.min(w, 1850), height: 800 });
        const heads = await page.$$eval("#tk-list thead th", (ns) => ns.filter((n) => n.offsetParent !== null).length);
        if (heads !== 8) bad.push(`${w}: ${heads} columns`);
        bad.push(...await tkFaults(page));
      }
      check(`tickets fit ${lang}: 901 to 1850 px: eight columns, each text whole, no sideways scroll`, bad.length === 0, bad.slice(0, 6).join(" | ") + " (" + bad.length + ")");
      // up to 900 px the rows are folded as before: no head, the net at the right of the number, on one line
      const folded = [];
      for (const w of [360, 390, 599, 600, 768, 900]) {
        await page.setViewportSize({ width: w, height: 800 });
        folded.push(...await page.evaluate(() => { const out = [], w = innerWidth;
          if (document.querySelector("#tk-list thead").offsetParent !== null) out.push(w + ": a table head");
          if (document.documentElement.scrollWidth > w + 1 || document.querySelector(".tk-scroll").scrollWidth > document.querySelector(".tk-scroll").clientWidth) out.push(w + ": sideways scroll");
          for (const r of document.querySelectorAll("#tk-list tr.tk-row")) {
            const n = r.querySelector(".tk-net").getBoundingClientRect(), no = r.querySelector(".tk-numcell").getBoundingClientRect();
            if (n.right > w || n.left < no.left || Math.abs(n.top - no.top) > 12) out.push(w + ": the net is not at the right of the number");
          }
          return out; }));
      }
      check(`tickets fit ${lang}: up to 900 px folded, the net beside the number`, folded.length === 0, folded.slice(0, 6).join(" | "));
      check(`tickets fit ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // F4: the verb on the button, the state on the ticket
  await run("void in Russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await page.evaluate(() => { setLang("ru"); location.hash = "#/tickets"; });
    await page.waitForSelector("#tk-status");
    check("void ru: the filter names the state", norm(await page.textContent("#tk-status option[value=void]")) === "Аннулирован");
    await page.evaluate(() => { location.hash = "#/ticket/30000000-0000-4000-8000-000000000003"; });
    await page.waitForSelector("#void");
    check("void ru: the button is the verb", norm(await page.textContent("#void")) === "Аннулировать", await page.textContent("#void"));
    await page.click("#void"); await page.fill("#void-reason", "Zz проверка."); await page.click("#void-go");
    const c = await cfInfo(page);
    check("void ru: the last button of the confirm is the verb", c.ok === "Аннулировать" && c.title === "Аннулировать D-000001?", JSON.stringify(c));
    await yes(page);
    await page.waitForSelector("#era-reminder");
    check("void ru: the ticket then says the state", norm(await page.textContent("#screen-ticket .tk-status")) === "АННУЛИРОВАН" && !(await page.$("#void")));
    check("void ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
