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
    // 120-character names, a Colibri number of 40 characters as the main one and as the other one
    const n120 = (s) => s.repeat(20).slice(0, 120), no40 = "C-" + "1049010000".repeat(4).slice(0, 38);
    add(4, { client_name: n120("Zz Вымышленная Длиннофамильная "), ticket: { ticket_no: "D-000104", colibri_no: no40, colibri_check: "differs" } }, { brand_raw: "", item_name: n120("Grand Heritage Calendar "), net: 1245600000 });
    add(5, { client_name: n120("ZzНеразрывноеИмя"), ticket: { ticket_no: "D-000105", colibri_no: no40, display_no: no40, colibri_check: null } }, { kind: "refund", brand_raw: "", item_name: n120("Unbrokenname"), net: 1245600000 });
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
      if (/tk-net/.test(name) && c.tagName === "TD" && c.firstElementChild.getClientRects().length > 1) out.push(`${w}: the net is on two lines`);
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
    // the number is a 44 px target; the row's own heading; and it keeps the keyboard focus when the list is drawn again
    const nums = await page.$$eval("#tk-list a.tk-no", (ns) => ns.map((n) => { const b = n.getBoundingClientRect(); return b.width >= 44 && b.height >= 44 && n.closest("th").getAttribute("scope") === "row"; }));
    check("tickets: each number is a target of 44 px and heads its row", nums.length === 4 && nums.every(Boolean), nums.join());
    await page.focus("#tk-list a.tk-no >> nth=1");
    const focusOf = () => page.evaluate(() => document.activeElement.textContent);
    const f1 = await focusOf(); await page.evaluate(() => loadTickets()); await page.waitForFunction(() => !S.tk.busy);
    check("tickets: the list drawn again keeps the focus on the same ticket", f1 === (await focusOf()) && /^[CD]-/.test(f1), f1 + " / " + (await focusOf()));
    check("tickets: table with a filled mist header; Posted is plain text, a difference from Colibri is a tag", await page.evaluate(() => {
      const t = document.querySelector("#screen-tickets table.tbl"), th = t && t.querySelector("thead th");
      const rows = [...t.querySelectorAll("tr.tk-row")].map((r) => [r.querySelector(".tk-st").textContent.trim(), [...r.querySelectorAll(".tag")].map((x) => x.textContent).join()].join("|"));
      return !!th && getComputedStyle(th).backgroundColor === "rgb(211, 220, 233)" && rows.filter((x) => x === "Posted|").length === 3 && rows.includes("PostedDiffers from Colibri|Differs from Colibri");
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
      const amt = r.querySelector(".tk-net .money"), cs = getComputedStyle(amt);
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
      await page.waitForFunction(() => document.querySelectorAll("#tk-list tr.tk-row").length === 9);
      const nets = (await page.$$eval("#tk-list td.tk-net", (ns) => ns.map((n) => n.textContent))).map(norm);
      check(`tickets fit ${lang}: the refund and the large sale are listed`, nets.includes("-24 600 000") && nets.includes("1 245 600 000") && nets.includes("-1 245 600 000"), nets.join());
      // The list folds by the room in its frame (900 px), not by the window: at every width each text is whole in its cell,
      // the net on one line, nothing scrolls sideways; as a table eight columns, folded no head, a label over every value,
      // and the net at the right of the number.
      const bad = [], seen = new Set();
      for (const w of [360, 390, 599, 600, 719, 720, 721, 768, 810, 899, 900, 901, 989, 990, 991, 992, 993, 1000, 1024, 1080, 1100, 1191, 1192, 1193, 1194, 1280, 1366, 1500, 1700, 1850]) {
        await page.setViewportSize({ width: w, height: 800 });
        const f = await page.evaluate(() => {
          const t = document.querySelector("#tk-list"), fr = t.closest(".frame"), cs = getComputedStyle(fr), out = [], w = innerWidth;
          const room = fr.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), heads = [...t.querySelectorAll("thead th")].filter((n) => n.offsetParent !== null).length;
          if (heads !== (room > 900 ? 8 : 0)) out.push(`${w}: ${heads} columns in ${room} px`);
          if (!heads) for (const r of t.querySelectorAll("tr.tk-row")) {
            const n = r.querySelector(".tk-net").getBoundingClientRect(), no = r.querySelector(".tk-numcell").getBoundingClientRect();
            if (n.left < no.right || Math.abs(n.top - no.top) > 1) out.push(w + ": the net is not at the right of the number");
            if ([...r.querySelectorAll("td")].some((c) => !/\S/.test(getComputedStyle(c, "::before").content.replace(/["']/g, "")))) out.push(w + ": a value without its label");
          }
          if ([...t.querySelectorAll("a.tk-no")].some((a) => a.getBoundingClientRect().height < 44)) out.push(w + ": a ticket number under 44 px");
          if ([...t.querySelectorAll("a.tk-no")].some((a) => /^[CD]-\d{6}$/.test(a.textContent) && ((x) => { x.selectNodeContents(a); return x.getClientRects().length > 1; })(document.createRange()))) out.push(w + ": an ordinary number on two lines");
          return { out, heads };
        });
        seen.add(f.heads);
        bad.push(...f.out, ...await tkFaults(page));
      }
      check(`tickets fit ${lang}: 360 to 1850 px: a table from 901 px of room, folded under it; each text whole, no sideways scroll`, bad.length === 0 && seen.has(0) && seen.has(8), bad.slice(0, 6).join(" | ") + " (" + bad.length + ")");
      check(`tickets fit ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // wave 6, slice 6.4, part B: one ticket in two frames; Void quiet until the last button; what a printed page holds
  await run("one ticket in two frames", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000003" });
    await page.waitForSelector("#screen-ticket .tl-row");
    const boxes = () => page.evaluate(() => [...document.querySelectorAll(".tk-two > .frame")].map((n) => { const r = n.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), b: Math.round(r.bottom) }; }));
    const at = {};
    for (const w of [360, 899, 900, 1024, 1850]) { await page.setViewportSize({ width: w, height: 800 }); at[w] = await boxes(); check(`one ticket ${w}: no sideways scroll`, await noHScroll(page)); }
    const side = ([a, b]) => a.t === b.t && b.l === a.l + a.w + 16 && a.w > b.w, under = ([a, b]) => a.l === b.l && b.t === a.b + 16;
    check("one ticket: two frames side by side from 900 px, one under the other below", [900, 1024, 1850].every((w) => side(at[w])) && [360, 899].every((w) => under(at[w])), JSON.stringify(at));
    await page.setViewportSize({ width: 1024, height: 768 });
    const red = () => page.$$eval("#screen-ticket .btn", (ns) => ns.filter((n) => n.classList.contains("danger") || getComputedStyle(n).color === "rgb(140, 47, 47)").length);
    check("one ticket: Void is a secondary button, nothing red on the page", (await red()) === 0 && (await page.$eval("#void", (n) => n.className)) === "btn");
    await page.focus("#show-receipt"); await page.keyboard.press("Enter"); await page.waitForSelector("#screen-ticket .receipt");
    check("one ticket: the receipt opens under the frames, the focus stays on its button", (await page.evaluate(() => document.activeElement.id)) === "show-receipt");
    const paper = () => page.evaluate(() => ["screen-head", "tk-two", "tk-receipt", "tk-actions"].filter((c) => { const n = document.querySelector("#screen-ticket ." + c); return n && n.getClientRects().length; }).join());
    await page.emulateMedia({ media: "print" });
    const p1 = await paper();
    await page.emulateMedia({ media: "screen" }); await page.click("#show-receipt"); await page.emulateMedia({ media: "print" });
    const p2 = await paper();
    check("one ticket: on paper the receipt alone when it is shown, else the ticket", p1 === "tk-receipt" && p2 === "screen-head,tk-two", p1 + " / " + p2);
    await page.emulateMedia({ media: "screen" });
    await page.click("#void"); await page.click("#void-go");
    const er = await page.$eval("#void-reason", (n) => [n.getAttribute("aria-invalid"), (document.getElementById(n.getAttribute("aria-describedby")) || {}).textContent, document.activeElement === n]);
    check("one ticket: no reason: the error belongs to the field, which has the focus", er.join("|") === "true|Write the reason for the void.|true" && (await red()) === 0, er.join("|"));
    await page.type("#void-reason", "Zz");
    check("one ticket: typing takes the error away", !(await page.$("#void-err")) && (await page.getAttribute("#void-reason", "aria-invalid")) === null);
    await page.click("#void-cancel");
    check("one ticket: Cancel gives the focus back to Void", (await page.evaluate(() => document.activeElement.id)) === "void");
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForSelector("#tk-list .tk-row");
    await page.emulateMedia({ media: "print" });
    const list = await page.evaluate(() => [".tk-asked", ".tk-filters", "#tk-list"].map((s) => document.querySelector(s).getClientRects().length > 0).join());
    check("tickets on paper: the list and its period in words, without the fields", list === "true,false,true" && /^\d+ \w+ \d{4} – \d+ \w+ \d{4}$/.test(await page.textContent(".tk-asked")), list + " " + await page.textContent(".tk-asked"));
    check("one ticket: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("comparison on a phone", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { mode: "live", touch: true });
    await postTap(page, "abort");
    await readyToPost(page); await page.click("#post"); await unknownNow(page); await runCheckUI(page);
    await page.evaluate(() => { location.hash = "#/ticket/30000000-0000-4000-8000-000000000003"; });
    await page.waitForSelector("#compare"); await page.click("#compare"); await page.waitForSelector("#oc-compare");
    const c = await page.evaluate(() => { const t = document.querySelector(".oc-cmp"), td = t.querySelector("tbody td"); return { head: t.tHead.getClientRects().length, w: td.getBoundingClientRect().width, label: getComputedStyle(td, "::before").content, red: t.querySelectorAll("tr.diff .tag.alert").length }; });
    check("comparison 390: each point is a block, the values wide enough to read, with their headings", c.head === 0 && c.w > 120 && c.label === '"This sale"' && c.red > 0, JSON.stringify(c));
    check("comparison 390: no sideways scroll", await noHScroll(page));
    check("comparison 390: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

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
