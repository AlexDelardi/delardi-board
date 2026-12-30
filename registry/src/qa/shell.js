// The shell: the gate and the hand-over, the header and its menu, Lock and the idle lock and what the sale keeps across them,
// leaving the till, the languages, phones and tablets, the confirms, and the kit in the built page.
// One of the files qa/test.js runs; alone:  node qa/test.js shell
const { fs, path, mock, ROOT, PAGE_URL, BUILT, check, norm, CF, yes, no, cfInfo, rowsAre, setup, hubCalls, hubSession,
  login, gates, handedOver, addLine, lineText, valOf, toPay, addPay, toReview, post, outcomeText, waitOutcome,
  noHScroll, smallButtons, barParts, barTitle, openMenu, closeMenu, chooseLang, shot, draftOf, openClientPanel,
  openSokolova, holdNew } = require("./lib");

module.exports = async (run, browser) => {
  // F3: leaving the till asks first while a sale is on screen
  const stubOut = async (page) => {
    await page.route(ROOT + "crm/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p id=away>crm</p>" }));
    await page.route(ROOT, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p id=away>landing</p>" }));
  };
  // With a sale on screen only a way out of the till asks (the wordmark, a tool in the menu); a section and Lock do not.
  const confirmText = async (page) => { await page.waitForSelector(CF); return norm(await page.textContent(CF)); };
  const stay = async (page) => { await no(page); await page.waitForSelector(CF, { state: "detached" }); await page.waitForTimeout(150); };
  // The new screens at every width, EN and RU; the slice's screenshots (W42B_SHOTS: the resume list and the review with a new client)
  const W42B_SHOTS = process.env.W42B_SHOTS || "";
  const bshot = async (page, name) => {
    if (!W42B_SHOTS) return;
    fs.mkdirSync(W42B_SHOTS, { recursive: true });
    await page.evaluate(() => document.querySelector("#toast").classList.remove("show"));   // the toast is not part of the screen
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(W42B_SHOTS, name + ".png") });
  };
  // ----------------------------------------------------------------- login
  await run("login", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("login: no session: the till hands over to the home page's sign-in", (await gates(page)).join() === "registry" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    check("login: the page has no passcode card of its own, and never calls unlock", !(await page.$("#gate")) && !(await page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.crm.calls.some((c) => c.action === "unlock"));
    await login(page, "demo");
    await page.waitForSelector("#screen-sale");
    const band = norm(await page.textContent(".training-band").catch(() => ""));
    check("login: the right one opens the sale screen with the TRAINING banner", /TRAINING/.test(band), band);
    check("login: the token is kept in sessionStorage", await page.evaluate(() => !!sessionStorage.getItem("sales_session")));
    check("login: no request leaves for anything but the API", foreign.length === 0, foreign.join(" "));
    check("login: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("sale kept across sign-in", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false });
    await page.waitForSelector("#lines");
    check("single sign-in: the till opens on the shared session, with no passcode card", !(await page.$("#gate")) && !(await page.$("#hub-cover")));
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    hubCalls.length = 0;
    await Promise.all([page.waitForURL(ROOT + "?next=registry"), page.evaluate(() => lockNow())]);
    check("single sign-in: Lock ends the session everywhere and goes to the home page to sign in", hubCalls.some((c) => c.action === "lock") && (await page.evaluate(() => localStorage.getItem("delardi_session"))) === null);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());   // signed in again on the home page
    await page.goto(PAGE_URL);
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("single sign-in: the sale on screen is back after signing in again", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first && /sale in progress is kept: 2 pieces/.test(await page.textContent("#toast")), await page.textContent("#toast"));
    check("single sign-in: it is put back once, not on every load", (await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))) === null);
    check("single sign-in: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The session ends while the till is open (the API answers 401 to the next call, or the "still here" signal does):
  // the page goes to the home page and the sale on screen is offered again, with the same line, on the way back.
  await run("another screen starts at its top", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 700 }, { touch: true });
    for (const c of ["2000000000031", "2000000000048"]) await addLine(page, c);
    await page.evaluate(() => scrollTo(0, 400));
    check("screens: the sale is scrolled down before Payment", await page.evaluate(() => scrollY > 200));
    await page.evaluate(() => { location.hash = "#/pay"; }); await page.waitForSelector("#screen-pay");
    check("screens: Payment opens at its top", await page.evaluate(() => scrollY) === 0);
    await page.evaluate(() => { scrollTo(0, 200); renderAll(); });
    check("screens: drawing the same screen again moves nothing", await page.evaluate(() => scrollY > 0 || document.documentElement.scrollHeight <= innerHeight));
    check("screens: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("lock carries no place", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await Promise.all([page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry")), page.click(".kit-head button.kit-hbtn:has-text('Lock')")]);
    check("Lock: the hand-over to the home page carries no place (the deep address is not sent)", page.url() === ROOT + "?next=registry", page.url());
    await ctx.close();
  });
  await run("sale kept across a refused session", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    mock.state.sessions.clear();                      // the session is gone on the server: the next call is answered 401
    await Promise.all([page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry")), page.evaluate(() => api("reference").catch(() => {}))]);
    check("refused session: the page goes to the home page's sign-in, with the place it was at", page.url().startsWith(ROOT + "?next=registry#at=%23%2Fsale"), page.url());
    check("refused session: the sale on screen is set aside in the tab for the trip", JSON.parse(await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))).sale.lines.length === 1);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());   // signed in again on the home page
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("refused session: the kept sale is offered again with the same line", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first && /sale in progress is kept: 1 piece/.test(await page.textContent("#toast")), await page.textContent("#toast"));
    check("refused session: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("session ended over a question", async () => {
    // 6.2, GPT review P3: the session ends while the till's question is open. The sale is set aside, nothing is sent.
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hub: true, login: false, touch: true, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    mock.state.drafts.push(draftOf(20, "ZZ.00.40001"));
    await page.evaluate(() => loadDrafts());
    await page.route((u) => /[?&]next=/.test(u.href), (r) => r.fulfill({ status: 204, body: "" }));   // the page stays to be looked at
    for (const [name, sel, action] of [["Cancel it", "#drafts [data-draft='20'] .draft-cancel", "cancel_draft"], ["Resume", "#drafts [data-draft='20'] .draft-resume", null]]) {
      await page.tap("#suspended"); await page.waitForSelector(sel); await page.waitForTimeout(150);
      await page.tap(sel); await page.waitForSelector(CF); await page.waitForTimeout(350);
      const p = await page.evaluate(() => { const r = document.querySelector("[data-kit-ok]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      const sent = mock.state.calls.length;
      await page.evaluate(() => kitHubEnd(TOOL_ID, "", "ended"));
      const top = await page.evaluate((p) => { const n = document.elementFromPoint(p[0], p[1]); return n && n.id; }, p);
      await page.touchscreen.tap(p[0], p[1]); await page.waitForTimeout(150);
      const k = await page.evaluate(() => [document.querySelectorAll(".kit-confirm").length, JSON.parse(sessionStorage.getItem("sales_kept_sale") || "{}"), S.sale.lines.length]);
      check("ended over " + name + ": the cover takes the tap where the button was, the question is gone", top === "hub-cover" && k[0] === 0, [top, k[0]].join());
      check("ended over " + name + ": nothing is sent, the sale on screen is set aside as it was", mock.state.calls.length === sent && mock.state.drafts.length === 1 && k[1].sale && k[1].sale.lines.length === 1 && !k[1].sale.draft_id && k[2] === 1, JSON.stringify([mock.state.calls.slice(sent).map((c) => c.action), k]));
      // as if signed in again, for the next question
      await page.evaluate((s) => { localStorage.setItem("delardi_session", s); kitHubLeaving = false; document.getElementById("hub-cover").remove(); document.getElementById("app").inert = false; document.querySelectorAll(".modal-wrap").forEach((n) => n.remove()); }, hubSession());
    }
    check("ended over a question: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("sale kept across the 30-minute cover", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, clock: true, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    hubCalls.length = 0;
    await page.clock.fastForward("31:00");            // 31 minutes without input in any tab: the page covers itself
    await page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry"), { timeout: 8000 }).catch(() => {});
    check("30 minutes idle: the till goes to the home page, with the place", page.url() === ROOT + "?next=registry&why=idle#at=%23%2Fsale", page.url());
    check("30 minutes idle: the sale on screen is set aside for the trip", JSON.parse((await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))) || "{}").sale?.lines.length === 1);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());   // signed in again on the home page
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("30 minutes idle: the kept sale is offered again with the same line", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first);
    check("30 minutes idle: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("sale kept across the still-here signal", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, clock: true, hash: "#/sale", touchStatus: 401 });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    hubCalls.length = 0;
    await page.clock.fastForward("06:00");            // six minutes without the server hearing from this session
    await Promise.all([page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry")), page.keyboard.press("a")]);
    check("still here: the server's 401 sends the till to the home page, with the place", hubCalls.some((c) => c.action === "touch") && page.url().startsWith(ROOT + "?next=registry&why=ended#at=%23%2Fsale"), page.url());
    check("still here: the sale on screen is set aside for the trip", JSON.parse(await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))).sale.lines.length === 1);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("still here: the kept sale is offered again with the same line", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first);
    check("still here: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The shared session is gone but the tab's own token is still accepted: the page leaves for the home page and must
  // not take (and so lose) the kept sale on the way.
  await run("sale kept when the shared session is gone", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    await page.evaluate(() => keepSale());
    await page.evaluate(() => localStorage.removeItem("delardi_session"));
    // the home page is slow to arrive, so the page that is leaving keeps running for a while: it must not take the sale
    await page.route(ROOT + "?*", async (r) => { await new Promise((res) => setTimeout(res, 1500)); await r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>home</title>" }).catch(() => {}); });
    await page.reload({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(900);
    check("kept sale: the page that is leaving did not take the kept sale", (await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_kept_sale") || "null")).catch(() => "gone")) !== null);
    await page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry"), { timeout: 5000 }).catch(() => {});
    check("kept sale: with the shared session gone the page leaves for the home page", page.url().startsWith(ROOT + "?next=registry"), page.url());
    check("kept sale: and the sale is still in the tab for the way back", (await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_kept_sale") || "null"))) !== null);
    await ctx.close();
  });

  // ------------------------------------------------------------ idle lock
  await run("idle lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true, clock: true });
    await addLine(page, "2000000000031");
    await page.clock.fastForward("14:00");
    check("idle lock: not before 15 minutes", (await gates(page)).length === 0);
    await page.clock.fastForward("01:30");
    await handedOver(page);
    check("idle lock: the till is handed to the home page's sign-in after 15 minutes", (await gates(page)).join() === "registry");
    check("idle lock: the token is dropped", await page.evaluate(() => !sessionStorage.getItem("sales_session")));
    await login(page);
    check("idle lock: after signing in again the lines are still there", (await page.$$("#lines .line")).length === 1);
    check("idle lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("idle desktop", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { clock: true });
    await addLine(page, "2000000000031");
    await page.clock.fastForward("20:00");
    await page.waitForTimeout(200);
    check("idle lock: a desktop with a mouse does not lock", (await gates(page)).length === 0);
    await ctx.close();
  });

  // The words stand with their screens, in one dictionary where the later file wins: a key said in two files says the same.
  await run("one word", async () => {
    const vm = require("vm"), src = path.join(__dirname, "..");
    const list = /^MODULES = \[(.*)\]$/m.exec(fs.readFileSync(path.join(src, "build.py"), "utf8"))[1];
    const files = ["app.js"].concat(Array.from(list.matchAll(/'([^']+)'/g), (m) => m[1])).filter((f) => f !== "../../ui/registry.js");
    const said = {}, two = [];
    let n = 0;
    for (const f of files) {
      const text = fs.readFileSync(path.join(src, f), "utf8");
      const lists = Array.from(text.matchAll(/^(?:Object\.assign\(RU, |const RU = )(\{[\s\S]*?^\})/gm), (m) => vm.runInNewContext("(" + m[1] + ")"));
      if (lists.length !== (text.match(/Object\.assign\(RU\b|const RU\b/g) || []).length) two.push(f + ": a list of words that this check cannot read");
      for (const words of lists) for (const [k, v] of Object.entries(words)) {
        n++;
        if (k in said && said[k][1] !== v) two.push(`"${k}": ${said[k][0]} «${said[k][1]}», ${f} «${v}»`);
        said[k] = [f, v];
      }
    }
    check(`one word: an English key said in two files has the same Russian (${n} words in ${files.length} files)`, n > 400 && two.length === 0, two.join("; "));
  });

  // -------------------------------------------------------------- russian
  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    const txt = await page.textContent("#screen-sale");
    check("russian: Новая продажа on the sale screen", /Новая продажа/.test(txt));
    check("russian: the line keeps its piece", (await page.$$("#lines .line")).length === 1 && /Белое золото/.test(await lineText(page, 1, ".l-spec")));
    check("russian: the banner is in Russian", /ОБУЧЕНИЕ/.test(await page.textContent(".training-band")));
    check("russian: Walk-in reads as the till's word, not the CRM's 'how we met'", norm(await page.textContent("#walk-in")) === "Без карты клиента",
      norm(await page.textContent("#walk-in")));
    check("russian: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a held piece's status tag stays in its column, EN and RU, both iPad sizes
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    for (const lang of ["en", "ru"]) {
      await run(`status tag fit ${lang} ${vp.width}`, async () => {
        const { ctx, page, errors } = await setup(browser, vp);
        if (lang === "ru") { await chooseLang(page, "ru"); await page.waitForSelector("#screen-sale"); }
        await page.fill("#q", "Glam");
        await page.waitForFunction(() => /Glam/.test(document.querySelector("#sugg").textContent));
        const r = await page.evaluate(() => {
          const row = [...document.querySelectorAll("#sugg .sg")].find((n) => /Glam/.test(n.textContent));
          const t = row.querySelector(".state").getBoundingClientRect(), p = row.querySelector(".sg-p").getBoundingClientRect(), w = row.getBoundingClientRect();
          return { tr: t.right, pl: p.left, tl: t.left, wl: w.left, wr: w.right, tb: t.bottom, wb: w.bottom, tt: t.top, wt: w.top, p: p.width };
        });
        check(`search: held tag stays clear of the price (${lang} ${vp.width})`, r.tr <= r.pl + 0.5 && r.tl >= r.wl && r.tr <= r.wr && r.tt >= r.wt && r.tb <= r.wb, JSON.stringify(r));
        check(`search: no script errors (${lang} ${vp.width})`, errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  // ----------------------------------------------------------------- ipad
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    const tag = vp.width + "x" + vp.height;
    await run("ipad " + tag, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      await addLine(page, "2000000000031");
      await addLine(page, "2000000000048");
      await page.click("#lines .line:nth-child(2) .l-seller");
      await page.fill("#q", "Messika");
      await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 3);
      check(`ipad ${tag}: sale screen — no sideways scroll`, await noHScroll(page));
      let small = await smallButtons(page);
      check(`ipad ${tag}: sale screen — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-sale-" + tag);
      await page.fill("#q", "");
      await toPay(page);
      await addPay(page, "cash", "100 000 000");
      await page.click("#add-card");
      check(`ipad ${tag}: payment screen — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: payment screen — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-pay-" + tag);
      await page.click("[data-card=visa]");
      await page.fill(".pay-row:nth-child(2) input.amt", "176 500 000");
      await page.dispatchEvent(".pay-row:nth-child(2) input.amt", "change");
      await post(page);
      await page.waitForSelector("#screen-receipt .receipt");
      check(`ipad ${tag}: receipt — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: receipt — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-receipt-" + tag);
      check(`ipad ${tag}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  /* ================================================== UI kit (shell) checks */
  await run("kit shell", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    // the shared bar (ui/shell.js): 1024 wide, wordmark, rule, full name, the person, Lock, burger; no Tools drop-down, no EN/RU
    check("kit: the bar is the kit's (header.kit-head.kit-bar), one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("kit: 1024 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("kit: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    check("kit: the wordmark goes home, the person is the signed-in name", await page.evaluate(() =>
      document.querySelector("header.kit-head a.kit-brand").getAttribute("href") === "../" &&
      document.querySelector("header.kit-head [data-part=person]").textContent === S.name && S.name === "Till Manager"));
    check("kit: no theme switch", await page.evaluate(() => ![...document.querySelectorAll("[title], [aria-label]")]
      .some((n) => /theme|тема/i.test((n.getAttribute("title") || "") + " " + (n.getAttribute("aria-label") || "")))));
    check("kit: no dark mode on the page", await page.evaluate(() => !document.documentElement.hasAttribute("data-theme") &&
      !document.documentElement.classList.contains("sysdark")));
    check("name: the tab title is the full name, the top bar the full name at 1024 px", await page.title() === "Delardi Cash Registry" && (await barTitle(page)) === "Cash Registry");
    check("name: the nav is named by the registry", (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Cash Registry");
    // the menu, the same at every width: the tools, then this tool's sections (its tabs), the current one marked
    await openMenu(page);
    const tools = await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()));
    const cur = await page.$$eval("#kit-menu [data-part=tools] [aria-current=page]", (ns) => ns.map((n) => n.textContent.trim()));
    check("kit menu: the registry's tools, in its order, this one marked", tools.join() === "Registry,Inventory,CRM,Catalogue,Tasks,Performance,Labels,Access" && cur.join() === "Registry", tools.join() + " / " + cur.join());
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("kit menu: this tool's sections are its tabs, New sale current", (await secs()) === "New sale=#/sale*,Tickets=#/tickets,Admin=#/admin", await secs());
    check("kit menu: the person and Lock are in it", /Till Manager/.test(await page.textContent("#kit-menu [data-part=person]")) && !!(await page.$("#kit-menu [data-part=lock]")));
    await page.click("#kit-menu [data-part=sections] a[href='#/tickets']");
    await page.waitForSelector("#kit-menu", { state: "detached" });
    await page.waitForFunction(() => location.hash === "#/tickets");
    await openMenu(page);
    check("kit menu: a section chosen in it is shown, and marked current next time", (await secs()) === "New sale=#/sale,Tickets=#/tickets*,Admin=#/admin" &&
      norm(await page.textContent(".kit-tabs .kit-tab[aria-current=page]")) === "Tickets", await secs());
    // a language change in the menu redraws the page: one panel, still open, in Russian
    await page.click('#kit-menu [data-kit-key="lang:ru"]');
    await page.waitForFunction(() => document.documentElement.lang === "ru");
    check("kit menu: a language change keeps one panel, open, in Russian", await page.evaluate(() => document.querySelectorAll("#kit-menu").length === 1 &&
      /Этот инструмент/.test(document.querySelector("#kit-menu").textContent)) && (await barTitle(page)) === "Касса" && await page.title() === "Delardi Касса");
    await page.click('#kit-menu [data-kit-key="lang:en"]');
    await page.waitForFunction(() => document.documentElement.lang === "en");
    await closeMenu(page);
    check("name: back to English, the tab follows", await page.title() === "Delardi Cash Registry");
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForSelector("#screen-sale");
    // the other widths: iPad portrait (the person goes to the menu) and a phone; the burger everywhere
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(100);
    check("kit: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger" && (await barTitle(page)) === "Cash Registry", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(100);
    check("kit: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Registry");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`kit: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(50);
    await chooseLang(page, "ru");
    check("name: Russian, the full name in the bar and the tab", (await barTitle(page)) === "Касса" && await page.title() === "Delardi Касса", await page.title());
    await chooseLang(page, "en");
    check("kit: tabs are kit tabs, New sale current", norm(await page.textContent(".kit-tabs .kit-tab[aria-current=page]")) === "New sale");
    check("kit: the training band is a kit band", await page.evaluate(() => {
      const b = document.querySelector(".band.training-band");
      return !!b && b.querySelector(".lbl").textContent === "TRAINING";
    }));
    await openMenu(page);
    for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(50);
      check(`kit: no sideways scroll at ${vp.width}×${vp.height} on the sale screen (menu open)`, await noHScroll(page));
    }
    check("dates: fmtDate gives 16 Nov 2026 and 16 ноя 2026", await page.evaluate(() => {
      const iso = "2026-11-16T09:05:00Z";
      const en = fmtDate(iso); LANG = "ru"; const ru = fmtDate(iso); LANG = "en";
      return en === "16 Nov 2026" && ru === "16 ноя 2026" &&
        fmtDate("2026-11-16T20:30:00Z") === "17 Nov 2026";      // Tashkent is UTC+5
    }));
    check("dates: fmtTime is pinned to Tashkent (20:30Z → 17 Nov 01:30)", await page.evaluate(() =>
      fmtDate("2026-11-16T20:30:00Z") === "17 Nov 2026" && fmtTime("2026-11-16T20:30:00Z") === "01:30"));
    // a redraw while a kit dialog is open (Help) leaves the page behind it inert
    await page.click("#kit-menu [data-part=help]"); await page.waitForSelector(".kit-dlg-wrap");
    await page.evaluate(() => renderAll());
    const behind = await page.evaluate(() => ({ inert: $("#app").inert, hidden: $("#app").getAttribute("aria-hidden"), dlg: document.querySelectorAll(".kit-dlg-wrap").length }));
    check("kit dialog: a redraw while Help is open keeps the page behind it inert", behind.inert === true && behind.hidden === "true" && behind.dlg === 1, behind);
    await page.keyboard.press("Escape"); await page.waitForSelector(".kit-dlg-wrap", { state: "detached" });
    const after = await page.evaluate(() => ({ inert: $("#app").inert, hidden: $("#app").getAttribute("aria-hidden") }));
    check("kit dialog: closed, the page is usable again", after.inert === false && after.hidden !== "true", after);
    await openMenu(page);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("kit: lock closes the menu and takes it out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    check("kit shell: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("kit lock panel", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await page.evaluate(() => document.body.appendChild(Object.assign(document.createElement("div"), { className: "panel-wrap" })));
    await page.evaluate(() => lockDown());
    check("kit: lock removes any detail panel", !(await page.$(".panel-wrap")));
    await ctx.close();
  });
  await run("kit css", async () => {
    const r = require("child_process").spawnSync(process.execPath, [path.join(__dirname, "..", "..", "..", "qa", "kit.cjs")], { encoding: "utf8" });
    check("kit: node qa/kit.cjs passes on the built page", r.status === 0, (r.stderr || r.stdout).trim().split("\n")[0]);
  });

  // ------------------------------------------------------------ lock hides client data (Codex finding, PR #5)
  await run("lock hides client data", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true, clock: true });
    await addLine(page, "2000000000031");
    await openClientPanel(page);
    await page.click("#new-client");
    await page.waitForSelector("#addwrap #add-name");
    await page.fill("#add-name", "Zz Locktest");
    await page.clock.fastForward("15:30");
    await handedOver(page);
    check("lock: the add-client form is gone", !(await page.$("#addwrap")));
    check("lock: the client panel is gone", !(await page.$("#client-panel .panel")) && !(await page.$("#client-panel")));
    check("lock: no typed client name left on the page", !/Zz Locktest/.test(await page.content()));
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- lock vs. pending client lookups (fix round 1)
  await run("lock vs pending lookups", async () => {
    const gateOver = async (page) => (await gates(page)).join() === "registry";
    // (a) lock inside the 300 ms debounce window
    let t = await setup(browser, { width: 1024, height: 768 });
    await addLine(t.page, "2000000000031");
    await openClientPanel(t.page);
    await t.page.fill("#client-q", "Соколова");
    await t.page.evaluate(() => lockDown());
    await t.page.waitForTimeout(1000);
    check("lock: a typed search does not bring the client panel back", !(await t.page.$("#client-panel")) && await gateOver(t.page));
    await t.ctx.close();
    // (b) lock while a client lookup is in flight
    t = await setup(browser, { width: 1024, height: 768 });
    await addLine(t.page, "2000000000031");
    await openClientPanel(t.page);
    await t.page.evaluate(() => { const orig = call; call = async (...a) => { await new Promise((r) => setTimeout(r, 500)); return orig(...a); }; });
    await t.page.fill("#client-q", "Соколова");
    await t.page.waitForTimeout(350);
    await t.page.evaluate(() => lockDown());
    await t.page.waitForTimeout(1200);
    check("lock: an answer arriving after the lock draws no client panel", !(await t.page.$("#client-panel")) && await gateOver(t.page));
    await t.ctx.close();
  });

  // ------------------------------------------------- the new screens on iPad
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    const tag = vp.width + "x" + vp.height;
    await run("ipad screens " + tag, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      await openSokolova(page);
      check(`ipad ${tag}: client panel — no sideways scroll`, await noHScroll(page));
      let small = await smallButtons(page);
      check(`ipad ${tag}: client panel — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-client-" + tag);
      await page.click("#client-close");
      await page.click("a.kit-tab[href='#/tickets']");
      await page.waitForSelector("#screen-tickets tr.tk-row");
      check(`ipad ${tag}: tickets — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: tickets — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-tickets-" + tag);
      await page.click("#screen-tickets tr.tk-row >> nth=0");
      await page.waitForSelector("#screen-ticket .tl-row");
      check(`ipad ${tag}: ticket — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: ticket — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-ticket-" + tag);
      await page.click("a.kit-tab[href='#/admin']");
      await page.waitForSelector("#screen-admin #mode-live");
      check(`ipad ${tag}: admin — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: admin — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-admin-" + tag);
      check(`ipad ${tag} screens: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // ------------------------------------- every screen at both iPad sizes
  // No sideways scroll always; named screenshots (SHOTS) for a visual pass.
  for (const vp of [{ width: 1024, height: 768, land: true }, { width: 768, height: 1024, land: false }]) {
    const tag = vp.width + "x" + vp.height;
    await run("screens pass " + tag, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      const calm = () => page.waitForFunction(() => !document.querySelector('#toast.show')).catch(() => {});
      const out = (n1, n2) => (vp.land ? n1 : n2);
      await addLine(page, "2000000000031");
      await addLine(page, "2000000000048");
      check(`screens ${tag}: no watermark monogram`, !(await page.$(".watermark")));
      check(`screens ${tag}: sale — no sideways scroll`, await noHScroll(page));
      await calm(); await shot(page, out("01-sale", "08-sale-portrait"));
      await page.fill("#q", "Messika");
      await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 3);
      check(`screens ${tag}: search — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "02-search"); }
      await page.fill("#q", "");
      await openSokolova(page);
      check(`screens ${tag}: client — no sideways scroll`, await noHScroll(page));
      await calm(); await shot(page, out("05-client", "10-client-portrait"));
      await page.evaluate(() => document.querySelector("#client-panel .panel-scrim").click());
      await page.waitForSelector("#client-panel .panel", { state: "detached" });
      await toPay(page);
      await addPay(page, "cash", "100 000 000");
      check(`screens ${tag}: payment — no sideways scroll`, await noHScroll(page));
      await calm(); await shot(page, out("03-payment", "09-payment-portrait"));
      await page.click("#add-card");
      await page.click("[data-card=visa]");
      await page.fill(".pay-row:nth-child(2) input.amt", "176 500 000");
      await page.dispatchEvent(".pay-row:nth-child(2) input.amt", "change");
      await post(page);
      await page.waitForSelector("#screen-receipt .receipt");
      check(`screens ${tag}: receipt — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "04-receipt"); }
      await page.click("a.kit-tab[href='#/tickets']");
      await page.waitForSelector("#screen-tickets tr.tk-row");
      check(`screens ${tag}: tickets — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "06-tickets"); }
      await page.evaluate(() => lockDown());
      await handedOver(page);
      check(`screens ${tag}: lock — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "07-lock"); }
      check(`screens ${tag}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  /* ================================================== final-review fixes */
  // ---------------------------------------------- I2: the till switched elsewhere
  await run("stale mode", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "31 500 000");
    const n0 = mock.state.tickets.length;
    mock.switchModeBehind("live");                       // the administrator goes Live on the PC
    mock.state.calls.length = 0;
    await post(page);
    await waitOutcome(page, /switched to live/);
    const first = mock.state.calls.find((c) => c.action === "post_once");
    check("stale mode: the post carries the mode the screen shows", first && first.expect_mode === "training", JSON.stringify(first));
    check("stale mode: refused, nothing posted", mock.state.tickets.length === n0);
    check("stale mode: the message is shown in the box", /the till was switched to live — reload/.test(await outcomeText(page)), await outcomeText(page));
    await page.waitForSelector(".training-band", { state: "detached" });
    check("stale mode: the TRAINING banner goes", !(await page.$(".training-band")));
    check("stale mode: the reference is reloaded", mock.state.calls.some((c) => c.action === "reference"));
    check("stale mode: still on the review screen, sale kept", !!(await page.$("#screen-review")) && (await page.evaluate(() => S.sale.payments.length)) === 1);
    mock.state.calls.length = 0;
    await post(page);
    const ask = page.locator("dialog[open], .kit-layer, [role=dialog], [role=alertdialog]").filter({ hasText: "Post this as a real sale?" }).last();
    await ask.waitFor();
    check("stale mode: a sale begun in Training is not posted Live without a word", /begun in Training, and the till is Live now/.test(await ask.textContent()) && !mock.state.calls.some((c) => c.action === "post_once"));
    await ask.getByRole("button", { name: "Do not post" }).click();
    check("stale mode: Do not post leaves the sale on the review", !!(await page.$("#screen-review")) && !mock.state.calls.some((c) => c.action === "post_once") && (await page.evaluate(() => S.sale.lines.length)) === 1);
    await post(page);
    await page.waitForTimeout(350);                              // the kit's guard against a double tap (ui/confirm.js)
    await page.getByRole("button", { name: "Post a real sale" }).click();
    await page.waitForSelector("#screen-receipt .receipt");
    const again = mock.state.calls.find((c) => c.action === "post_once");
    check("stale mode: posting again (now knowingly Live) goes through as D-", /D-000003/.test(await page.textContent("#screen-receipt")) &&
      again && again.expect_mode === "live", JSON.stringify(again && again.expect_mode));
    check("stale mode: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("mode from replies", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("mode from replies: TRAINING at first", !!(await page.$(".training-band")));
    mock.switchModeBehind("live");
    await page.fill("#q", "Messika");
    await page.waitForSelector(".training-band", { state: "detached", timeout: 5000 }).catch(() => {});
    check("mode from replies: a search answer in Live removes the banner", !(await page.$(".training-band")));
    mock.switchModeBehind("training");
    await page.evaluate(() => loadDrafts());
    await page.waitForSelector(".training-band", { timeout: 5000 }).catch(() => {});
    check("mode from replies: a drafts answer in training brings it back", !!(await page.$(".training-band")));
    mock.switchModeBehind("live");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector(".training-band", { state: "detached", timeout: 5000 }).catch(() => {});
    check("mode from replies: a ping answer updates it too", !(await page.$(".training-band")) && await page.evaluate(() => S.mode === "live"));
    mock.switchModeBehind("training");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    mock.switchModeBehind("live");
    mock.state.calls.length = 0;
    await page.click("#suspend");
    await page.waitForFunction(() => /switched to live/.test(document.querySelector("#toast").textContent));
    const sus = mock.state.calls.find((c) => c.action === "suspend");
    check("mode from replies: suspend carries expect_mode and is refused after a switch", sus && sus.expect_mode === "training" &&
      mock.state.drafts.length === 0 && (await page.$$("#lines .line")).length === 1, JSON.stringify(sus && sus.expect_mode));
    check("mode from replies: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* ============================================== logo and no machine translation (16 Nov) */
  await run("logo and translation", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const h = await page.evaluate(() => ({
      tr: document.documentElement.getAttribute("translate"),
      meta: !!document.querySelector('meta[name="google"][content="notranslate"]'),
      src: document.querySelector(".kit-brand img").getAttribute("src").slice(0, 26),
      hh: document.querySelector(".kit-brand img").getBoundingClientRect().height,
    }));
    check("page: browsers are told not to machine-translate it (translate=no + google notranslate)", h.tr === "no" && h.meta, JSON.stringify(h));
    check("logo: the header wordmark is the vector master (SVG), 18px high", h.src.startsWith("data:image/svg+xml") && Math.round(h.hh) === 18, JSON.stringify(h));
    await page.evaluate(() => lockDown());
    check("logo: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("leave the till", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    await addLine(page, "2000000000031");
    await openMenu(page);
    await page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    const d = await confirmText(page);
    check("leave: with sale lines a tool in the menu asks first", /Leave the till\?/.test(d) && /The sale on screen will be lost\./.test(d) &&
      norm(await page.textContent(CF + " [data-kit-ok]")) === "Leave" && norm(await page.textContent(CF + " [data-kit-cancel]")) === "Stay" &&
      await page.$eval(CF + " [data-kit-ok]", (b) => b.matches(".btn.primary")), d);
    check("leave: the menu is closed while it asks", !(await page.$("#kit-menu")));
    await stay(page);
    check("leave: Stay keeps the sale and the URL", page.url().startsWith(PAGE_URL) && (await page.$$("#lines .line")).length === 1, page.url());
    // a section in the menu
    await openMenu(page);
    await page.click("#kit-menu [data-part=sections] a[href='#/tickets']");
    await page.waitForFunction(() => location.hash === "#/tickets");
    check("leave: a section in the menu goes straight there, with no question", !(await page.$(CF)) && page.url() === PAGE_URL + "#/tickets", page.url());
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForSelector("#screen-sale");
    check("leave: the sale is kept after going to a section and back", (await page.$$("#lines .line")).length === 1);
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForSelector("#screen-sale");
    // Lock, in the bar and in the menu
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("leave: Lock in the bar locks straight away, with no question", !(await page.$(CF)) && await page.evaluate(() => S.locked));
    await login(page);
    await page.waitForSelector("#screen-sale");
    check("leave: the sale is kept after Lock and sign-in", (await page.$$("#lines .line")).length === 1);
    // and Leave goes
    await openMenu(page);
    await page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    await confirmText(page);
    await yes(page);
    await page.waitForURL(ROOT + "crm/");
    check("leave: Leave goes to the tool", page.url() === ROOT + "crm/", page.url());
    await page.goto(PAGE_URL);
    await page.waitForSelector("#q");
    await addLine(page, "2000000000031");
    await page.click(".kit-head a.kit-brand");
    check("leave: the wordmark asks too", /Leave the till\?/.test(await confirmText(page)));
    await yes(page);
    await page.waitForURL(ROOT);
    check("leave: Leave from the wordmark goes to the landing page", page.url() === ROOT, page.url());
    check("leave: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("leave the till by Lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await openMenu(page);
    await page.click("#kit-menu [data-part=lock]");
    await handedOver(page);
    check("leave: Lock in the menu locks straight away, no question, the menu gone", !(await page.$(CF)) &&await page.evaluate(() => S.locked && !document.querySelector("#kit-menu")) && (await gates(page)).join() === "registry", (await gates(page)).join());
    check("leave by Lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("leave the till, empty sale", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("leave: with no sale lines Lock locks straight away", !(await page.$(CF)) && await page.evaluate(() => S.locked));
    await ctx.close();
    const b = await setup(browser, { width: 1024, height: 768 });
    await stubOut(b.page);
    await openMenu(b.page);
    await b.page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    await b.page.waitForURL(ROOT + "crm/", { timeout: 3000 }).catch(() => {});
    check("leave: with no sale lines a tool in the menu goes straight there", b.page.url() === ROOT + "crm/", b.page.url());
    await b.ctx.close();
  });
  await run("leave the till RU", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    await addLine(page, "2000000000031");
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    await openMenu(page);
    await page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    const d = await confirmText(page);
    check("leave (RU): the question is in Russian", /Уйти из кассы\?/.test(d) && /Продажа на экране будет потеряна\./.test(d) &&
      norm(await page.textContent(CF + " [data-kit-ok]")) === "Уйти" && norm(await page.textContent(CF + " [data-kit-cancel]")) === "Остаться", d);
    await ctx.close();
  });

  // F4 + F9: lock closes the card menu and makes the page behind it inert
  await run("lock resets the card menu and makes #app inert", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await page.click("#add-card");
    await page.waitForSelector(".card-menu");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("lock: the card menu is closed by the lock", await page.evaluate(() => payMenuOpen === false));
    const foc = await page.evaluate(() => { const b = document.querySelector(".kit-head .kit-burger"); b.focus();
      return { inert: document.querySelector("#app").inert === true, focused: document.activeElement === b }; });
    check("lock: #app is inert, Tab cannot reach the menu button", foc.inert && !foc.focused, JSON.stringify(foc));
    await login(page);
    await page.waitForSelector("#screen-pay");
    check("lock: after signing in again #app is not inert and the card menu is shut", await page.evaluate(() => document.querySelector("#app").inert === false) &&
      !(await page.$(".card-menu")));
    await ctx.close();
  });

  // F5: a dialog opened over the client panel is on top of it
  await run("modal above panel", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await page.evaluate(() => { document.body.appendChild(Object.assign(document.createElement("div"), { className: "panel-wrap", id: "probe-panel" })); kitConfirm({ title: "Probe", body: "x", ok: "Probe", lang: "en" }); });
    await page.waitForSelector(CF);
    check("dialogs: a confirm opened over a panel is on top", await page.evaluate(() => {
      const r = document.querySelector(".kit-confirm [data-kit-ok]").getBoundingClientRect();
      return !!document.elementFromPoint(r.left + 4, r.top + 4).closest(".kit-confirm");
    }));
    await ctx.close();
  });

  // F7: Russian at 768 — one header row, the client panel footer fits
  await run("russian header at 768", async () => {
    const { ctx, page } = await setup(browser, { width: 768, height: 1024 });
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    await page.evaluate(() => { S.name = "Zz Константиновна Длиннофамильная-Тестова"; renderAll(); });   // a long signed-in name
    await page.waitForSelector("#screen-sale");
    const h = await page.$eval(".kit-head", (n) => n.getBoundingClientRect().height);
    check("RU 768: the header stays one row of 56 px", Math.round(h) === 56, String(h));
    check("RU 768: no sideways scroll", await noHScroll(page));
    check("RU 768: the bar holds wordmark, rule, full name, Lock, burger; the long name is in the menu", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await openMenu(page);
    check("RU 768: the menu shows the long name in full", (await page.textContent("#kit-menu [data-part=person]")).includes("Zz Константиновна Длиннофамильная-Тестова"));
    await closeMenu(page);
    await page.click("#find-client");
    await page.waitForSelector("#client-q");
    await page.fill("#client-q", "Соколова");
    await page.waitForSelector("#client-results .cl-row");
    await page.click("#client-results .cl-row >> nth=0");
    await page.waitForSelector("#client-card .cc-name");
    const o = await page.evaluate(() => { const f = document.querySelector(".cp-foot"), p = f.closest(".panel").getBoundingClientRect();
      return { wrap: getComputedStyle(f).flexWrap, out: [...f.querySelectorAll("button, a")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.right > p.right + 0.5 || r.left < p.left - 0.5); }).map((b) => b.textContent) }; });
    check("RU 768: the client panel footer wraps and its buttons stay inside the panel", o.wrap === "wrap" && o.out.length === 0, JSON.stringify(o));
    await ctx.close();
  });

  // Phones (guideline v2, section 4): one slim navy row with a menu button, the tabs pinned, nothing wider than the screen.
  for (const [w, h] of [[390, 844], [360, 720]]) {
    await run("phone " + w, async () => {
      const L = "phone " + w;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true });
      const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((x) => (x.id || x.textContent || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      const pinned = () => page.evaluate(() => { window.scrollTo(0, 400); const t = document.querySelector("#app > .top").getBoundingClientRect(); return [Math.round(Math.max(0, t.bottom)), window.innerHeight, window.scrollY]; });
      const TAPS = "#app button, #app a.kit-tab, #app select, #app input:not([type=hidden]):not([type=checkbox])";
      // clipped is as bad as scrolling: nothing drawn in the page may reach past the right edge
      const cut = () => page.$$eval("#main *", (ns) => ns.filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && !n.closest(".kit-tabs"); }).map((n) => (n.className || n.tagName) + " " + n.textContent.trim().slice(0, 16)).slice(0, 4));
      check(L + ": the header is one navy row of 56 px with a menu button", !!(await page.$("header.kit-head .kit-burger")) && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + ": the bar holds the wordmark, the short name and the burger only", (await barParts(page)) === "brand,title,burger" && (await barTitle(page)) === "Registry", await barParts(page));
      check(L + ": tools, language and lock are not in the bar", !(await page.$(".kit-head .kit-lang")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.isVisible(".kit-head [data-part=lock]")));
      check(L + ": the menu button is 44 px and says what it is", (await page.$eval("header.kit-head .kit-burger", (n) => { const r = n.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && n.getAttribute("aria-label") === "Menu" && n.getAttribute("aria-expanded") === "false"; })));
      check(L + ": the sale screen does not scroll sideways", await noH());
      await page.fill("#q", "2000000000031"); await page.press("#q", "Enter"); await page.waitForSelector("#lines .line");
      await page.fill("#q", "ZZ.00.2");
      await openMenu(page);
      check(L + ": the menu holds the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
        /Till Manager/.test(await page.textContent("#kit-menu [data-part=person]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")));
      check(L + ": the open menu is marked on its button", (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "true");
      // the menu is a panel from the side: the page under it does not move
      await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);   // slid in
      const dr = await page.evaluate(() => { const p = document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect(); return { l: Math.round(p.left), r: Math.round(p.right), t: Math.round(p.top), b: Math.round(p.bottom), w: window.innerWidth, h: window.innerHeight,
        head: Math.round(document.querySelector(".kit-head").getBoundingClientRect().height), tabs: Math.round(document.querySelector(".kit-tabs").getBoundingClientRect().top), scrim: !!document.querySelector("#kit-menu .kit-shell-scrim") }; });
      check(L + ": the menu is a panel on the right edge, the full height of the screen", dr.r === dr.w && dr.t === 0 && dr.b === dr.h && dr.l >= dr.w * 0.1 && dr.scrim, JSON.stringify(dr));
      check(L + ": the header and the tabs stay where they were under it", dr.head === 56 && dr.tabs === 56 + (await page.evaluate(() => Math.round(document.querySelector("#app > .top").getBoundingClientRect().top))), JSON.stringify(dr));
      check(L + ": the tools are listed straight away, this one marked", JSON.stringify(await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.filter((l) => l.getBoundingClientRect().height >= 44).map((l) => l.textContent.trim()))) === JSON.stringify(["Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Labels", "Access"])
        && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Registry");
      check(L + ": the sections are listed, New sale marked", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join())) === "New sale*,Tickets,Admin");
      check(L + ": focus moves into the menu", await page.evaluate(() => !!document.activeElement.closest("#kit-menu")));
      await page.click('#kit-menu [data-kit-key="close"]');
      check(L + ": its close button closes it", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      await openMenu(page);
      await page.mouse.click(12, Math.round(dr.h / 2));
      check(L + ": a tap beside the panel closes it", !(await page.$("#kit-menu")) && (await page.$$("#lines .line")).length === 1 && (await page.inputValue("#q")) === "ZZ.00.2");
      await openMenu(page);
      check(L + ": opening the menu keeps the sale and what is being typed", (await page.$$("#lines .line")).length === 1 && (await page.inputValue("#q")) === "ZZ.00.2");
      check(L + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, (await small("#kit-menu button, #kit-menu a")).join());
      await page.keyboard.press("Escape");
      check(L + ": Escape closes the menu and returns to its button", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      await page.fill("#q", "");
      check(L + ": everything to tap on the sale is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      check(L + ": no text under 11 px on the sale", (await tiny()).length === 0, (await tiny()).join());
      const [pin, vh, sy] = await pinned();
      check(L + ": scrolled, only the tabs and the training line stay pinned (under 15% of the screen)", sy > 0 ? pin > 40 && pin <= vh * 0.15 : true, pin + " of " + vh);
      check(L + ": scrolled, the navy row is gone and the tabs are still there", sy > 0 ? await page.evaluate(() => document.querySelector(".kit-head").getBoundingClientRect().bottom <= 1 && document.querySelector(".kit-tabs").getBoundingClientRect().top >= -1) : true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, "p01-sale-" + w);
      for (const [hash, name] of [["#/pay", "payment"], ["#/tickets", "tickets"], ["#/ticket/30000000-0000-4000-8000-000000000002", "ticket"], ["#/admin", "admin"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(250);
        check(L + ": " + name + " does not scroll sideways", await noH());
        check(L + ": nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        check(L + ": everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        check(L + ": no text under 11 px on " + name, (await tiny()).length === 0, (await tiny()).join());
        await shot(page, "p02-" + name + "-" + w);
      }
      // Russian runs longer: the same screens again
      await openMenu(page); await page.click('#kit-menu [data-kit-key="lang:ru"]'); await page.waitForTimeout(200);
      check(L + ": choosing a language keeps the menu open, now in Russian", (await page.$$("#kit-menu")).length === 1 && /Этот инструмент/.test(await page.textContent("#kit-menu")) && (await barTitle(page)) === "Касса");
      await closeMenu(page);
      check(L + " RU: the header is still one row of 56 px", (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + " RU: the tabs are on one row", (await page.$eval(".kit-tabs", (n) => Math.round(n.getBoundingClientRect().height))) <= 50);
      for (const [hash, name] of [["#/admin", "admin"], ["#/tickets", "tickets"], ["#/sale", "sale"], ["#/pay", "payment"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(250);
        check(L + " RU: " + name + " does not scroll sideways", await noH());
        check(L + " RU: nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        if (name === "sale") check(L + " RU: the sale's bar is at the bottom of the window, two rows, at most 120 px", await page.$eval("#sale-foot", (n) => { const r = n.getBoundingClientRect(), p = document.querySelector("#to-pay").getBoundingClientRect(); return getComputedStyle(n).position === "sticky" && r.height <= 120 && Math.round(r.bottom) === window.innerHeight && r.width === window.innerWidth && p.height === 52 && p.width > window.innerWidth * 0.55; }));
        if (name === "tickets") check(L + " RU: each ticket filter has its full width", await page.$$eval(".tk-filters > select", (ns) => ns.every((n) => n.getBoundingClientRect().width > window.innerWidth * 0.8)));
        check(L + " RU: everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        await shot(page, "p03-ru-" + name + "-" + w);
      }
      const [pinR, vhR, syR] = await pinned();
      check(L + " RU: the pinned part stays under 15% of the screen", syR > 0 ? pinR <= vhR * 0.15 : true, pinR + " of " + vhR);
      check(L + ": no script errors", errors.length === 0, errors.join());
      await ctx.close();
    });
  }
  await run("phone to tablet", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await page.fill("#q", "2000000000031"); await page.press("#q", "Enter"); await page.waitForSelector("#lines .line");
    await openMenu(page);
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(200);
    check("phone turned: the full bar comes back, the burger stays, one menu still open", (await barParts(page)) === "brand,rule,title,lock,burger" && (await barTitle(page)) === "Cash Registry" &&
      (await page.$$("#kit-menu")).length === 1, await barParts(page));
    check("phone turned: the sale is still on screen", (await page.$$("#lines .line")).length === 1);
    check("phone turned: no script errors", errors.length === 0, errors.join());
    await ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone from the built page.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", hash: "#/admin" });
    await page.waitForSelector("#screen-admin #mode-training");
    // back to Training
    await page.click("#mode-training");
    const ti = await cfInfo(page);
    check("admin: back to Training asks on the kit's confirm, same words, Switch to Training on a primary button, Cancel focused", ti.title === "Switch the till back to Training?" &&
      ti.text.includes("From now on, sales posted here are test sales") && ti.ok === "Switch to Training" && ti.primary && !ti.danger && ti.focus, JSON.stringify(ti));
    check("admin: back to Training's list of changes, Live → Training", rowsAre(ti, [["Till mode", "Live", "Training"]]), JSON.stringify(ti.rows));
    mock.state.calls.length = 0;
    await page.keyboard.press("Enter");                       // Enter on the focused Cancel cancels
    await page.waitForSelector(CF, { state: "detached" });
    check("admin: Enter on the focused Cancel sends nothing, the till stays Live", !mock.state.calls.some((c) => c.action === "set_mode") && mock.state.mode === "live");
    await page.click("#mode-training");
    await page.waitForSelector(CF);
    await page.keyboard.press("Escape");
    await page.waitForSelector(CF, { state: "detached" });
    check("admin: Escape sends nothing", !mock.state.calls.some((c) => c.action === "set_mode") && mock.state.mode === "live");
    await page.click("#mode-training");
    await yes(page);
    await page.waitForSelector(".training-band");
    check("admin: Switch to Training sets training", mock.state.mode === "training");
    // the till's numbers back as the main ones
    await page.click("#main-colibri");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#main-colibri").getAttribute("aria-pressed") === "true");
    await page.click("#main-till");
    const ni = await cfInfo(page);
    check("main numbers: back to the till's, the kit's confirm, Use till numbers, Cancel focused", ni.title === "Make the till's numbers the main ones?" && ni.ok === "Use till numbers" &&
      ni.primary && ni.focus && ni.text.includes("The Colibri receipt number becomes optional."), JSON.stringify(ni));
    check("main numbers: the list of changes, Colibri → Till", rowsAre(ni, [["Main ticket numbers", "Colibri", "Till"]]), JSON.stringify(ni.rows));
    mock.state.calls.length = 0;
    await no(page);
    check("main numbers: Cancel keeps Colibri's", !mock.state.calls.some((c) => c.action === "set_main_no") && (await page.getAttribute("#main-colibri", "aria-pressed")) === "true");
    await page.click("#main-till");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#main-till").getAttribute("aria-pressed") === "true");
    check("main numbers: Use till numbers sets them", mock.state.calls.some((c) => c.action === "set_main_no" && c.main === "till"));
    // Russian
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-admin #mode-live");
    await page.click("#mode-live");
    const ru = await cfInfo(page);
    const want = await page.evaluate(() => ({ title: tr("Switch the till to Live?"), ok: tr("Go Live"), rows: [[tr("Till mode"), tr("Training"), tr("Live")]] }));
    check("admin (RU): the confirm in Russian, Отмена beside the verb", ru.title === want.title && ru.ok === want.ok && ru.cancel === "Отмена" && /[а-я]/.test(ru.ok) &&
      JSON.stringify(ru.rows) === JSON.stringify(want.rows) && /[а-я]/.test(ru.rows[0][0]), JSON.stringify({ ru, want }));
    await no(page);
    check("kit confirm: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // the void's list in Russian
    const b = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000003" });
    await chooseLang(b.page, "ru");
    await b.page.waitForSelector("#screen-ticket #void");
    await b.page.click("#void");
    await b.page.fill("#void-reason", "Zz проверка.");
    await b.page.click("#void-go");
    const vr = await cfInfo(b.page);
    const vw = await b.page.evaluate(() => [tr("Ticket"), tr("Total"), tr("Back in stock"), pl(1, "piece"), tr("so'm"), tr("Void this sale")]);
    check("void (RU): the list of changes in Russian", rowsAre(vr, [[vw[0], "", "D-000001"], [vw[1], "", "24 600 000 " + vw[4]], [vw[2], "", vw[3]]]) && vr.ok === vw[5] &&
      /[а-я]/.test(vw[2]) && /[а-я]/.test(vw[3]), JSON.stringify({ rows: vr.rows, vw }));
    await no(b.page);
    await b.ctx.close();
  });

  // ---- unsaved typing (ui/unsaved.js): only the Set the total sheet with a changed value; the sale on screen keeps
  // the till's own rule (above), untouched
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const q = async () => { await page.waitForSelector(CF); return page.evaluate(() => { const d = document.querySelector(".kit-confirm"), t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim();
      return { n: document.querySelectorAll(".kit-confirm").length, title: t(d.querySelector(".kit-dlg-title")), ok: t(d.querySelector("[data-kit-ok]")), cancel: t(d.querySelector("[data-kit-cancel]")), focus: document.activeElement === d.querySelector("[data-kit-cancel]") }; }); };
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForTimeout(60);
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#screen-sale");
    await addLine(page, "2000000000031");
    await page.fill("#q", "ZZ.00.20001"); await page.press("#q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("unsaved: the sale on screen is not unsaved typing: beforeunload is not prevented", (await unloadPrevented()) === false);
    const total0 = norm(await page.textContent("#total"));
    // nothing changed: Close and Escape close at once
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    check("unsaved: Set the total, nothing changed: not dirty", (await unloadPrevented()) === false);
    await page.click("#set-total-box-close"); await page.waitForTimeout(100);
    check("unsaved: Set the total, nothing changed: Close closes at once", (await confirms()) === 0 && !(await page.$("#set-total-box")));
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.waitForTimeout(60);
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("unsaved: Set the total, nothing changed: Escape closes at once", (await confirms()) === 0 && !(await page.$("#set-total-box")));
    // a changed value
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    const start = await valOf(page, "#set-total-in");
    await page.fill("#set-total-in", "47 000 000");
    check("unsaved: Set the total, a changed value: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#set-total-in", start.replace(/\s/g, ""));
    check("unsaved: Set the total, typed back to the same amount: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#set-total-in", "47 000 000");
    await page.focus("#set-total-in");
    for (const [name, how] of [["its Close", () => page.click("#set-total-box-close")], ["Escape", () => page.keyboard.press("Escape")],
      ["its scrim", () => page.mouse.click(10, 10)]]) {
      await how();
      const i = await q();
      check("unsaved: Set the total: " + name + " asks once, with the kit's question", kitQ(i) && (await confirms()) === 1, JSON.stringify(i));
      await no(page);
      check("unsaved: Set the total: Stay on " + name + " keeps the sheet, the value and the focus", !!(await page.$("#set-total-box")) && (await valOf(page, "#set-total-in")) === "47 000 000"
        && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "set-total-in");
    }
    await page.click("#set-total-box-close"); await q(); await yes(page);
    await page.waitForSelector("#set-total-box", { state: "detached" });
    check("unsaved: Set the total: Leave closes it, the total is as it was", norm(await page.textContent("#total")) === total0 && (await unloadPrevented()) === false && (await page.$$("#lines .line")).length === 2);
    // Cancel is the explicit discard: with a changed value it closes at once, nothing is applied, nothing is asked
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000");
    await page.click("#set-total-box .modal-foot .btn:not(.primary)"); await page.waitForTimeout(100);
    check("unsaved: Set the total: Cancel with a changed value closes at once, nothing applied, no question", (await confirms()) === 0 && !(await page.$("#set-total-box"))
      && norm(await page.textContent("#total")) === total0 && (await unloadPrevented()) === false);
    // the browser's Back with a changed value
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Set the total: Back asks once", kitQ(await q()));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Set the total: Stay on Back keeps the address, the history and the value", afterStay.hash === before.hash && afterStay.len === before.len && (await valOf(page, "#set-total-in")) === "47 000 000", JSON.stringify({ before, afterStay }));
    await page.goBack().catch(() => {});
    await q(); await yes(page);
    await page.waitForFunction(() => location.hash === "#/tickets"); await page.waitForTimeout(150);
    check("unsaved: Set the total: Leave on Back closes it and goes where one Back would have gone", !(await page.$("#set-total-box")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // the sale is still there: the sheet's Leave drops only the typed total
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#screen-sale");
    check("unsaved: the sale is untouched by the sheet's Leave", (await page.$$("#lines .line")).length === 2 && norm(await page.textContent("#total")) === total0);
    // the sheet's scrim covers the bar and the tabs: a click is sent to the element itself, as Enter on it would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    // a tab with the sheet changed: the kit's question once, never the till's
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000"); await page.focus("#set-total-in");
    await tap("a.kit-tab[href='#/tickets']");
    check("unsaved: Set the total: a tab asks once, with the kit's question", kitQ(await q()) && (await confirms()) === 1);
    await no(page);
    check("unsaved: Set the total: Stay on a tab keeps the sheet, the value and the till", !!(await page.$("#set-total-box")) && (await valOf(page, "#set-total-in")) === "47 000 000" && (await page.evaluate(() => location.hash)) === "#/sale");
    await tap("a.kit-tab[href='#/tickets']"); await q(); await yes(page);
    await page.waitForFunction(() => location.hash === "#/tickets"); await page.waitForTimeout(300);
    check("unsaved: Set the total: Leave on a tab goes there with no second question", (await confirms()) === 0 && !(await page.$("#set-total-box")) && (await unloadPrevented()) === false);
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#screen-sale");
    check("unsaved: the sale is untouched by Leave on a tab", (await page.$$("#lines .line")).length === 2 && norm(await page.textContent("#total")) === total0);
    // applied: nothing asks
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000"); await page.click("#set-total-ok");
    await page.waitForSelector("#set-total-box", { state: "detached" });
    check("unsaved: Set the total applied: nothing is dirty", (await unloadPrevented()) === false && /47 000 000/.test(norm(await page.textContent("#total"))));
    // a refused value keeps it dirty
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "99 000 000"); await page.click("#set-total-ok");
    check("unsaved: Set the total refused: still dirty", !!(await page.$("#set-total-err:not([hidden])")) && (await unloadPrevented()) === true);
    await page.click("#set-total-box-close");
    check("unsaved: Set the total refused: Close still asks", kitQ(await q()));
    await yes(page); await page.waitForSelector("#set-total-box", { state: "detached" });
    // the wordmark with the sheet changed and lines on the sale: the kit's question, then the till's own. The typed total
    // goes only once the till is left: Stay on the till's question keeps the sheet and the value.
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "48 000 000"); await page.focus("#set-total-in");
    await tap(".kit-head a.kit-brand");
    check("unsaved: the wordmark: the kit's question first", kitQ(await q()));
    await yes(page);
    await page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    check("unsaved: the wordmark: then the till asks, one question at a time", (await confirms()) === 1);
    await no(page); await page.waitForTimeout(150);
    check("unsaved: Stay on the till's question keeps the till, the sheet and the typed total", page.url().startsWith(PAGE_URL) && !!(await page.$("#set-total-box"))
      && (await valOf(page, "#set-total-in")) === "48 000 000" && (await page.$$("#lines .line")).length === 2 && (await unloadPrevented()) === true);
    await tap(".kit-head a.kit-brand");
    check("unsaved: the wordmark again: the kit's question", kitQ(await q()));
    await yes(page);
    await page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    await yes(page);
    await page.waitForURL(ROOT);
    check("unsaved: Leave on both questions goes to the landing page", page.url() === ROOT, page.url());
    // Lock with the sheet changed: the kit's question once, never the till's
    await page.goto(PAGE_URL); await page.waitForSelector("#q");
    await addLine(page, "2000000000031");
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "1 000"); await page.focus("#set-total-in");
    const lock = async () => {
      if (await page.$("header.kit-head [data-part=lock]")) return tap("header.kit-head [data-part=lock]");
      await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap("#kit-menu [data-part=lock]");
    };
    await lock();
    check("unsaved: Set the total: Lock asks once, with the kit's question", kitQ(await q()) && (await confirms()) === 1);
    await no(page);
    check("unsaved: Set the total: Stay on Lock keeps the sheet and the value", !!(await page.$("#set-total-box")) && (await valOf(page, "#set-total-in")) === "1 000" && (await page.evaluate(() => !S.locked)));
    await lock(); await q(); await yes(page);
    await handedOver(page); await page.waitForTimeout(300);
    check("unsaved: Set the total: Leave on Lock locks with no second question", (await confirms()) === 0 && (await page.evaluate(() => S.locked)) && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- opened from another tool's page, and the link to the client (ui/back.js)
  await run("cross-tool", async () => {
    const CRM = ROOT + "crm/", T4 = "#/ticket/30000000-0000-4000-8000-000000000004", TO = PAGE_URL + T4, FROM = CRM + "#DLD-9001";
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
    // the other tool is a blank page under the same made-up address (the tab's sessionStorage is shared with it)
    await page.route(CRM + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" }));
    const arrive = async (thing) => {
      await page.goto(FROM);
      await page.evaluate(([to, thing]) => {
        if (thing) sessionStorage.setItem("delardi_back", JSON.stringify({ from: "crm", thing, steps: 1, to, len: history.length + 1, at: Date.now() }));
        else sessionStorage.removeItem("delardi_back");
        location.assign(to);
      }, [TO, thing]);
      await page.waitForURL(TO);
      await page.waitForSelector("#screen-ticket .tk-meta");
    };
    const aside = async () => norm(await page.textContent("#screen-ticket .screen-head .aside"));
    await arrive("client");
    check("cross-tool: a ticket opened from a client's page: Back to client", (await aside()) === "← Back to client" && !!(await page.$("#tk-back")), await aside());
    const box = await page.$eval("#tk-back", (b) => { const r = b.getBoundingClientRect(), cs = getComputedStyle(b); return [r.height, cs.borderRadius, cs.boxShadow]; });
    check("cross-tool: the button is 44 px, square, no shadow", box[0] >= 44 && box[1] === "0px" && box[2] === "none", JSON.stringify(box));
    await chooseLang(page, "ru"); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: Russian: «Назад к клиенту»", (await aside()) === "← Назад к клиенту", await aside());
    await chooseLang(page, "en"); await page.waitForSelector("#screen-ticket .tk-meta");
    await page.reload(); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: after a refresh the way back is still there", (await aside()) === "← Back to client", await aside());
    // further inside the till: the list of tickets, then a ticket: the normal way out
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForSelector("#tk-list .tk-row");
    await page.evaluate((h) => { location.hash = h; }, T4); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: a ticket opened inside the till has ← Tickets", (await aside()) === "← Tickets" && !(await page.$("#tk-back")), await aside());
    await page.goBack(); await page.goBack(); await page.waitForSelector("#tk-back");
    await page.click("#tk-back"); await page.waitForURL(FROM);
    check("cross-tool: Back to client returns to the client's page", page.url() === FROM, page.url());
    // the second trip: the client's page still has the steps ahead of it, so the same link replaces them and the history does not grow
    const len2 = await page.evaluate(() => history.length);
    await page.evaluate(([to, from, thing]) => {
        sessionStorage.setItem("delardi_back", JSON.stringify({ from, thing, steps: 1, to, len: history.length + 1, at: Date.now(), ref: location.href }));
        location.assign(to);
      }, [TO, "crm", "client"]);
    await page.waitForURL(TO); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: the same link a second time (the history no longer): Back to client again", (await aside()) === "← Back to client" && (await page.evaluate(() => history.length)) <= len2, await aside());
    await page.click("#tk-back"); await page.waitForURL(FROM);
    check("cross-tool: and the second trip returns to the client's page too", page.url() === FROM, page.url());
    // no mark, and a mark that does not fit
    await arrive(null);
    check("cross-tool: opened with no mark: ← Tickets", (await aside()) === "← Tickets", await aside());
    await page.goto(FROM);
    await page.evaluate((to) => { sessionStorage.setItem("delardi_back", JSON.stringify({ from: "crm", thing: "client", steps: 1, to, len: history.length, at: Date.now() })); location.assign(to); }, TO);
    await page.waitForURL(TO); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: a mark that does not fit: ← Tickets, and the mark is gone", (await aside()) === "← Tickets" && (await page.evaluate(() => sessionStorage.getItem("delardi_back"))) === null, await aside());
    // leaving: the ticket's client opens the client's page in the CRM, in the same tab, with the mark
    const link = await page.$eval(".tk-meta a.tk-client-link", (a) => { const r = a.getBoundingClientRect(); return [a.getAttribute("href"), a.getAttribute("target"), r.height, a.textContent]; });
    check("cross-tool: the ticket's client is a link to the CRM, 44 px high, same tab", link[0] === "../crm/#DLD-9001" && link[1] === null && link[2] >= 44 && /DLD-9001/.test(link[3]), JSON.stringify(link));
    const len = await page.evaluate(() => history.length);
    await page.click(".tk-meta a.tk-client-link"); await page.waitForURL(FROM);
    const mark = await page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    check("cross-tool: the link writes the mark (from the till, a ticket)", !!mark && mark.from === "registry" && mark.thing === "ticket" && mark.to === FROM && mark.len === len + 1, JSON.stringify(mark));
    await page.goBack(); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: Back from the CRM shows the ticket again", /#\/ticket\/30000000-0000-4000-8000-000000000004$/.test(page.url()));
    // with a sale on screen the till asks before it is left
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#q");
    await addLine(page, "2000000000031");
    await page.evaluate((h) => { location.hash = h; }, T4); await page.waitForSelector(".tk-meta a.tk-client-link");
    await page.evaluate(() => sessionStorage.removeItem("delardi_back"));
    await page.click(".tk-meta a.tk-client-link");
    await page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    await no(page);
    check("cross-tool: with a sale on screen the link asks Leave the till?; Stay stays, with no mark", /#\/ticket\//.test(page.url()) && (await page.evaluate(() => sessionStorage.getItem("delardi_back"))) === null
      && (await page.evaluate(() => S.sale.lines.length)) === 1);
    check("cross-tool: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // a person without the CRM right: the client stays plain text
    const b = await setup(browser, { width: 1024, height: 768 }, { login: false, hash: T4 });
    await login(b.page, "nocrm"); await b.page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: without the CRM right the client is not a link", !(await b.page.$(".tk-meta a.tk-client-link")));
    await b.ctx.close();
  });
  for (const w of [360, 390, 768, 1024, 1280]) {
    for (const lang of ["en", "ru"]) {
      await run(`4.2b screens ${w} ${lang}`, async () => {
        const L = `${w} ${lang}: `;
        const { ctx, page, errors } = await setup(browser, { width: w, height: w < 600 ? 844 : 800 }, { mode: "live" });
        if (lang === "ru") await chooseLang(page, "ru");
        // two suspended sales, one by another person with a client on file, one with a new client
        await addLine(page, "2000000000031");
        await page.selectOption("#seller", "Zz Rep A.");
        await holdNew(page, "Zz Ахмедова Дилноза", "+998 93 111 22 33");
        await page.click("#suspend");
        await page.waitForFunction(() => S.drafts && S.drafts.length === 1);
        mock.state.drafts.push({ draft_id: 20, mode: "live", created_by: "Zz Rep B.", created_at: "2026-11-15T09:05:00Z", client_id: "DLD-9002", walk_in: false,
          seller: "Zz Rep B.", new_client: null, lines: [{ piece_id: mock.state.pieces.find((p) => p.serial === "ZZ.00.40001").piece_id, price_uzs: 245000000, discount_pct: 10, net_uzs: null, seller: null },
            { piece_id: mock.state.pieces.find((p) => p.serial === "ZZ.00.80001").piece_id, price_uzs: 99000000, discount_pct: 0, net_uzs: null, seller: null }] });
        await page.click("#suspended");
        await page.waitForFunction(() => document.querySelectorAll("#drafts .draft").length === 2);
        const list = norm(await page.innerText("#drafts"));
        check(L + "list: in the screen's language", lang === "ru" ? /Отложил\(а\) Zz Rep B\./.test(list) && /Новый клиент: Zz Ахмедова Дилноза/.test(list) && /2 изделия/.test(list)
          : /Suspended by Zz Rep B\./.test(list) && /New client: Zz Ахмедова Дилноза/.test(list) && /2 pieces/.test(list), list);
        check(L + "list: no sideways scroll", await noHScroll(page));
        check(L + "list: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "list: no stray null or undefined", !/\bnull\b|\bundefined\b|NaN/.test(list), list);
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) await bshot(page, `resume-list-${w}-${lang}`);
        // resume the one with the new client, and review it
        await page.click(`#drafts .draft:not([data-draft="20"]) .draft-resume`);
        await page.waitForFunction(() => S.sale.draft_id !== null && S.sale.new_client);
        await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
        await page.evaluate(() => { S.sale.payments = [{ method: "card", card_type: "humo", amount: saleTotal() }]; renderAll(); });
        await toReview(page);
        const rv = norm(await page.innerText("#screen-review"));
        check(L + "review: the new client and when it is saved, in the screen's language", lang === "ru"
          ? /Zz Ахмедова Дилноза · Новый клиент/.test(rv) && /сохранится в клиентской базе, когда вы нажмёте «Провести продажу»/.test(rv)
          : /Zz Ахмедова Дилноза · New client/.test(rv) && /New client, saved in the CRM when you press Post sale\./.test(rv), rv);
        check(L + "review: no sideways scroll", await noHScroll(page));
        check(L + "review: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) {
          const vp = page.viewportSize(), hh = await page.evaluate(() => document.documentElement.scrollHeight);
          if (hh > vp.height) await page.setViewportSize({ width: vp.width, height: hh });
          await bshot(page, `review-new-client-${w}-${lang}`);
          await page.setViewportSize(vp);
        }
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  // ------------------------------------------------------------ what opens over the page, on the kit's controller (ui/layer.js)
  // Each one: what opens it (a selector: where the focus must be again after it), what it is, what the page then holds.
  const PANELS = [
    { name: "Suspended list", opener: "#suspended", el: "#drafts-panel", box: "#drafts-panel .modal", gone: () => !document.querySelector("#drafts-panel") },
    { name: "Find client", opener: "#find-client", el: "#client-panel", box: "#client-panel .panel", gone: () => !document.querySelector("#client-panel") && S.cp === null },
    { name: "Set the total", opener: "#set-total", el: "#set-total-box", box: "#set-total-box .modal", focus: "#set-total-in", gone: () => !document.querySelector("#set-total-box") },
    { name: "New client", opener: "#new-client", el: "#addwrap", box: "#addwrap .addbox", focus: "#add-name", over: "#client-panel", gone: () => !document.querySelector("#addwrap") && S.add === null },
  ];
  const openPanel = async (page, p) => {
    if (p.over) { await page.click("#find-client"); await page.waitForSelector(p.opener); }
    await page.click(p.opener); await page.waitForSelector(p.box); await page.waitForTimeout(80);
  };
  for (const vp of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    await run("panels keep the keyboard " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp);
      await addLine(page, "2000000000031");
      for (const p of PANELS) {
        const L = `${p.name} ${vp.width}: `;
        await openPanel(page, p);
        const inside = () => page.evaluate((sel) => !!document.activeElement && !!document.querySelector(sel) && document.querySelector(sel).contains(document.activeElement), p.box);
        check(L + "the focus goes in", await inside() && (!p.focus || await page.$eval(p.focus, (n) => n === document.activeElement)), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
        check(L + "the page behind is inert, the panel is not", await page.evaluate(([el, over]) => document.querySelector("#app").inert === true && !document.querySelector(el).inert &&
          (!over || document.querySelector(over).inert === true), [p.el, p.over || null]));
        let out = 0;
        for (const key of ["Tab", "Shift+Tab"]) for (let i = 0; i < 25; i++) { await page.keyboard.press(key); if (!(await inside())) out++; }
        check(L + "50 times Tab, forwards and back, never leave it", out === 0, out);
        await page.keyboard.press("Escape");
        await page.waitForFunction((sel) => !document.querySelector(sel), p.el, { timeout: 2000 }).catch(() => {});
        check(L + "Escape closes it and nothing under it", await page.evaluate(p.gone) && (!p.over || !!(await page.$(p.over))));
        check(L + "the focus is back on what opened it", await page.$eval(p.opener, (n) => n === document.activeElement), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
        if (p.over) { await page.keyboard.press("Escape"); await page.waitForSelector(p.over, { state: "detached" }); }
        check(L + "the page is usable again", await page.evaluate(() => { const a = document.querySelector("#app"); return a.inert === false && a.getAttribute("aria-hidden") !== "true" && !kitLayerOpen(); }));
      }
      check(`panels ${vp.width}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  await run("panels redrawn while open", async () => {
    // a redraw of the page or of the panel leaves the panel open, the page behind shut and the focus where it was
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await openClientPanel(page, "Соколова");
    check("panels: typing in the search keeps the focus and the caret when the results come", await page.evaluate(() => document.activeElement.id === "client-q" && document.activeElement.selectionStart === document.activeElement.value.length));
    await page.focus("#client-results .cl-row"); await page.keyboard.press("Enter"); await page.waitForSelector("#use-client");
    check("panels: the client's row that was pressed still has the focus when the card is shown", await page.evaluate(() => document.activeElement.getAttribute("data-id") === "DLD-9001" && !!document.activeElement.closest("#client-panel")));
    await page.evaluate(() => { setLang("ru"); renderAll(); });
    check("panels: a page drawn again behind a panel stays shut", await page.evaluate(() => document.querySelector("#app").inert === true && !!document.querySelector("#client-panel") && !!document.activeElement.closest("#client-panel")));
    await page.keyboard.press("Escape"); await page.waitForSelector("#client-panel", { state: "detached" });
    check("panels: the page drawn meanwhile is usable, the focus on the button of the same name", await page.evaluate(() => document.querySelector("#app").inert === false && document.activeElement.id === "find-client"));
    check("panels redrawn: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("panels: Set the total asks, Lock does not", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    for (const [how, leave] of [["Escape", () => page.keyboard.press("Escape")], ["the scrim", () => page.mouse.click(8, 400)], ["its close button", () => page.click("#set-total-box-close")]]) {
      await page.click("#set-total"); await page.waitForSelector("#set-total-in");
      await page.waitForTimeout(80); await page.fill("#set-total-in", "31 000 000");
      await leave(); await page.waitForSelector(CF);
      check(`set total: ${how} asks before a typed total is thrown away`, /Leave without saving/.test(norm(await page.textContent(CF))));
      await no(page);
      check(`set total: ${how}, Stay keeps the sheet and the amount`, norm(await valOf(page, "#set-total-in")) === "31 000 000");
      await leave(); await yes(page); await page.waitForSelector("#set-total-box", { state: "detached" });
      check(`set total: ${how}, Leave closes it and the sale is as it was`, await page.evaluate(() => S.sale.lines[0].discount_pct === 0 && !kitLayerOpen()));
    }
    // Lock closes everything, one panel over another, without a question, and nothing of what was typed is left
    await page.click("#find-client"); await page.waitForSelector("#new-client"); await page.click("#new-client");
    await page.fill("#add-name", "Zz Typed Name");
    await page.evaluate(() => { toast("Zz Typed Name failed", true); lockNow(); });
    check("lock: the new-client form and the client panel go, without a question, and what they held", await page.evaluate(() =>
      !document.querySelector("#addwrap, .panel-wrap, .modal-wrap, .kit-dlg-wrap") && S.add === null && S.cp === null && !kitLayerOpen()));
    check("lock: an error that was still shown is gone", !/Zz Typed/.test(await page.evaluate(() => document.body.textContent.replace(/window\.[^]*/, ""))) && /Locked/.test(await page.textContent("#toast")));
    check("lock: the page is shut", await page.evaluate(() => document.querySelector("#app").inert === true));
    check("set total and lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("panels: Lock with typing in Set the total, and with a sheet that waits", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await page.click("#set-total"); await page.waitForSelector("#set-total-in"); await page.waitForTimeout(80); await page.fill("#set-total-in", "31 000 000");
    await page.evaluate(() => lockDown());
    check("lock: Set the total goes without a question", !(await page.$("#set-total-box")) && !(await page.$(CF)));
    await login(page, "demo"); await page.waitForSelector("#lines .line");
    // a question is open and a late answer has drawn a sheet under it: both go
    await page.evaluate(() => { S.sale.new_client = { name: "Zz Late Person" }; kitConfirm({ title: "Zz question?", ok: "Zz yes", lang: "en" }); openOnFile(["DLD-9001"]); lockDown(); });
    await page.waitForTimeout(100);
    check("lock: a sheet that waited under a dialog goes with it", await page.evaluate(() => !document.querySelector("#on-file, .kit-dlg-wrap") && !kitLayerOpen() && modals.size === 0));
    check("lock with typing: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ the notice at the bottom
  await run("toast", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { clock: true });
    const shown = () => page.$eval("#toast", (n) => n.classList.contains("show"));
    await page.evaluate(() => toast("Zz notice"));
    await page.clock.runFor(2900);
    const at29 = await shown();
    await page.clock.runFor(300);
    check("toast: a notice goes by itself after 3 seconds", at29 && !(await shown()));
    await page.evaluate(() => toast("Zz the server cannot answer now, and this sentence is long enough to take two lines on a phone", true));
    await page.clock.runFor(60000);
    const box = await page.$eval("#toast", (n) => { const r = n.getBoundingClientRect(), x = n.querySelector(".toast-x").getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth, x: x.width >= 44 && x.height >= 44, bg: getComputedStyle(n).backgroundColor }; });
    check("toast: an error stays until it is closed, inside the screen, its button 44 px", (await shown()) && box.in && box.x && box.bg === "rgb(255, 255, 255)", JSON.stringify(box));
    await page.click("#toast .toast-x");
    check("toast: its button closes it and is gone with it", !(await shown()) && !(await page.$("#toast .toast-x")));
    // slice 6.7: a notice does not take away an error nobody has closed yet; it stands over it for its 3 seconds
    const both = () => page.evaluate(() => {
      const t = document.querySelector("#toast"), e = t.querySelector(".toast-text"), n = t.querySelector(".toast-note"), b = n && n.getBoundingClientRect(), r = t.getBoundingClientRect();
      return { error: t.classList.contains("err") && t.classList.contains("show") ? e.textContent : "", x: !!t.querySelector(".toast-x"), note: n ? n.textContent : "",
        clear: !!n && (b.bottom <= r.top - 4 || b.top >= r.bottom + 4) && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight };
    });
    await page.evaluate(() => { toast("Zz error", true); toast("Zz notice"); });
    let two = await both();
    check("toast: an error stays when a notice comes, the notice stands clear of it", two.error === "Zz error" && two.x && two.note === "Zz notice" && two.clear, JSON.stringify(two));
    await page.evaluate(() => toast("Zz a second notice, and this sentence is long enough to take two lines on a phone"));
    two = await both();
    check("toast: the next notice takes the place of the notice, not of the error", two.error === "Zz error" && /^Zz a second/.test(two.note) && two.clear, JSON.stringify(two));
    await page.evaluate(() => document.documentElement.classList.add("kit-dlg-on"));      // a question on a phone: the notices are at the top
    two = await both();
    check("toast: both on the screen while a question is open too", two.clear, JSON.stringify(two));
    await page.evaluate(() => document.documentElement.classList.remove("kit-dlg-on"));
    await page.clock.runFor(3200);
    two = await both();
    check("toast: after 3 seconds the notice is gone, the error is not", two.error === "Zz error" && two.x && !two.note, JSON.stringify(two));
    await page.evaluate(() => toast("Zz notice"));
    await page.click("#toast .toast-x");
    check("toast: the error closed while a notice stands: the notice stays its 3 seconds", (await shown()) && !(await both()).error && norm(await page.textContent("#toast")) === "Zz notice" && !(await page.$("#toast .toast-x")));
    await page.clock.runFor(3200);
    check("toast: then it is gone too", !(await shown()));
    await page.evaluate(() => { toast("Zz error", true); toast("Zz another error", true); });
    check("toast: a newer error takes the place of an error", (await both()).error === "Zz another error");
    await page.evaluate(() => { toast("Zz Typed notice"); lockDown(); });
    check("toast: Lock takes both away", !(await shown()) && (await page.textContent("#toast")) === "");
    check("toast: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ the page of a screen, and the parts the screens are made of
  await run("page widths and parts", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1850, height: 1000 });
    await addLine(page, "2000000000031");
    const width = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(innerWidth - r.right), w: Math.round(r.width) }; });
    const sale = await width("#screen-sale");
    check("widths: the sale takes the window, 24 px at each side", sale.left === 24 && sale.right === 24, JSON.stringify(sale));
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForSelector("#screen-tickets");
    const tk = await width("#screen-tickets");
    check("widths: Tickets too", tk.left === 24 && tk.right === 24, JSON.stringify(tk));
    await page.evaluate(() => { location.hash = "#/admin"; }); await page.waitForSelector("#screen-admin");
    check("widths: Admin at most 1040 px", (await width("#screen-admin")).w === 1040, JSON.stringify(await width("#screen-admin")));
    const parts = await page.evaluate(() => {
      const main = document.querySelector("main");
      main.replaceChildren(errorPanel("Zz not posted", "Zz the reason", [el("p", { id: "zz-kept", text: "Zz stays" })]),
        screenBox("zz-wide", true, frame("Zz title", { id: "zz-f", aside: el("button", { class: "btn", text: "Zz" }) }, el("p", { text: "x" })), frame(null, { class: "zz-plain" }, "y")));
      const cs = (n) => getComputedStyle(n), f = document.querySelector("#zz-f"), e = document.querySelector(".err-panel");
      return { top: cs(f).borderTopWidth + " " + cs(f).borderTopColor, side: cs(f).borderLeftColor, head: !!f.querySelector(".phead h2.h2") && !!f.querySelector(".phead .aside .btn"),
        plain: !document.querySelector(".zz-plain .phead, .zz-plain h2"), gap: Math.round(document.querySelector(".zz-plain").getBoundingClientRect().top - f.getBoundingClientRect().bottom),
        alert: e.getAttribute("role") === "alert" && cs(e).borderLeftColor === "rgb(140, 47, 47)" && !!e.querySelector("#zz-kept"), across: Math.round(e.getBoundingClientRect().width) === innerWidth - 48 };
    });
    check("parts: a frame is sky with a navy top rule, its title over a rule, the next one 16 px under it", parts.top === "3px rgb(8, 41, 102)" && parts.side === "rgb(143, 168, 204)" && parts.head && parts.plain && parts.gap === 16, JSON.stringify(parts));
    check("parts: the error panel is an alert across the top, with what follows from it", parts.alert && parts.across, JSON.stringify(parts));
    check("widths and parts: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ the states of qa/states.js (pictures, the shared v4 checks)
  await run("states", async () => {
    const T = require("../../../qa/lib/v4tools.cjs"), lost = [];
    const states = require("./states");
    for (const state of states) {
      try {
        const o = await T.open(browser, { tool: "registry", state, lang: "ru", w: 1024, h: 768 });
        for (const sel of [].concat(state.here)) if (!(await o.page.isVisible(sel))) lost.push(state.name + ": " + sel + " is not drawn");
        const tab = await o.page.evaluate(() => { const t = document.querySelector(".kit-tab[aria-current=page]"); return t && t.getAttribute("href"); });
        if (tab !== state.tab) lost.push(state.name + ": the tab " + tab);
        if (o.errors.length) lost.push(state.name + ": " + o.errors.join(" | "));
        await o.close();
      } catch (e) { lost.push(state.name + ": " + e.message.split("\n")[0]); }
    }
    check("states: every screen of qa/states.js is reached and drawn, with no script error", states.length > 30 && lost.length === 0, lost.join(" || "));
  });
};
