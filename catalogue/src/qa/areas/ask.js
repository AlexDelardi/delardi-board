// "Ask": the button and the panel of the Catalogue's assistant (ask.js), against a stand-in for assistant-api (mock.js setAsk).
//   node qa/test.js ask
const { ok, open, unlock, count, settle, openMenu, menuSwitch, leaveClient, setLangUI, said, PAGE, API, ASK_API, MODELS, handle, quiet, setAsk, nextAsk, holdAsk, askWaiting, askGo, ASKED, setGone, setHeld, setFolds } = require("../page");

const CORS = { "Access-Control-Allow-Origin": "*" };
const PHONE = { viewport: { width: 390, height: 844 }, touch: true, mobile: true };
const asks = () => ASKED.filter((b) => b.action === "ask"), backs = () => ASKED.filter((b) => b.action === "feedback"), statuses = () => ASKED.filter((b) => b.action === "status");
const inStock = MODELS.filter((m) => m.in_stock && m.qty_stock && m.price_min_uzs && !m.colours), ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
const sized = MODELS.find((m) => m.in_stock && m.size_keys.length && !m.to_order && m !== ring), other = inStock.find((m) => m !== sized && m.brand !== sized.brand);
const T = "Zz which rings are here?";

const toList = async (page, hash = "#/list") => { await page.goto(PAGE + hash); await page.waitForSelector(".cards .card"); };
const show = async (page) => { await page.click("#ask-btn"); await page.waitForSelector(".sheet.ask"); };
const gone = (page) => page.waitForSelector(".sheet.ask", { state: "detached" });
const send = async (page, q = T) => { await page.fill("#ask-q", q); await page.click(".ask footer button[type=submit]"); };
const answered = (page, n = 1) => page.waitForFunction((k) => document.querySelectorAll(".ask .ask-text").length === k, n);
const buttons = async (page) => { await openMenu(page); const n = await count(page, "#kit-menu .ask-menu"); await page.keyboard.press("Escape"); return [await count(page, "#ask-btn"), n].join(); };
const signedIn = async (page) => { await unlock(page); await page.waitForSelector(".cards .card"); };

module.exports = async (browser) => {
  // ------------------------------------ where the button stands, and where nothing says that there is one
  {
    const { ctx, page, errors } = await open(browser);
    for (const [name, on, status] of [["switched off", false], ["a status that fails", true, [500, { error: "Zz broken" }]], ["no right to it", true, [403, { error: "Zz no", code: "right" }]], ["a refused status", true, [401, { error: "Zz no" }]], ["an answer that is not one", true, [200, null]]]) {
      setAsk(on, status); await signedIn(page); await toList(page); await settle(page);
      const a = await buttons(page);
      await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
      ok(a === "0,0" && await buttons(page) === "0,0" && statuses().length === 1, name + ": no button in the list, on the design page or in the menu", [a, statuses().length]);
      ok(await page.evaluate(() => !S.locked && !document.querySelector(".err-panel, #toast.show, .netbar")), name + ": no error is shown and the Catalogue stays open");
      await page.goto(PAGE + "#/");
    }
    // no line to the service
    setAsk(true); await page.route(ASK_API, (r) => r.abort("internetdisconnected"));
    await signedIn(page); await toList(page); await settle(page);
    ok(await buttons(page) === "0,0" && !(await count(page, ".netbar, .err-panel, #toast.show")), "a service that cannot be reached: no button, no band, no error");
    await page.unroute(ASK_API, undefined);
    await ctx.close();
    quiet(errors, "no assistant");
  }
  {
    setAsk(true);
    const { ctx, page, log, errors } = await open(browser);
    // the start page does not wait for it
    let free; const gate = new Promise((r) => { free = r; });
    const slow = async (r) => { await gate; return r.fallback(); };
    await page.route(ASK_API, slow);
    await signedIn(page);
    ok(await count(page, ".entry a") > 0 && log[0].action === "reference", "the start page is there while the status is on its way");
    await toList(page); await page.click("#q-list"); await page.keyboard.type("un");
    await page.evaluate(() => { window.__q = document.querySelector("#q-list"); });
    free(); await page.waitForSelector("#ask-btn");
    ok(await page.evaluate(() => document.activeElement.id === "q-list"), "the button arrives while somebody types in the search: the focus stays");
    await page.unroute(ASK_API, slow); await toList(page, "#/list?avail=all");
    ok(await page.evaluate(() => { const b = document.querySelector("#ask-btn"); return b.textContent === "Ask" && b.nextElementSibling === document.querySelector(".scope-tools .client-on") && b.getBoundingClientRect().height >= 44; }), "the button stands in the row above the grid, right before client view");
    ok(await buttons(page) === "1,1", "and in the menu");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok(await count(page, ".mp-actions #ask-btn") === 1 && await buttons(page) === "1,1", "and on the design page, once");
    // from the menu, on a page with no button of its own; the focus goes back to the menu's button
    await page.goto(PAGE + "#/brands"); await page.waitForSelector(".tile");
    await openMenu(page); await page.click("#kit-menu .ask-menu"); await page.waitForSelector(".sheet.ask");
    ok(!(await count(page, "#kit-menu")) && await page.evaluate(() => document.activeElement.id) === "ask-q", "the menu closes and the panel opens, on its field");
    await page.keyboard.press("Escape"); await gone(page); await settle(page);
    ok(await page.evaluate(() => document.activeElement.matches(".kit-burger")), "closed: the focus is on the menu's button");
    // client view: nothing of it, on every page
    await toList(page); await page.click(".client-on"); await settle(page);
    let left = await count(page, "#ask-btn, .ask-menu, .ask");
    await page.reload(); await page.waitForSelector(".card"); await settle(page);
    const asked = statuses().length;
    await page.evaluate((id) => go("#/model/" + id), ring.model_id); await page.waitForSelector(".mp-top"); left += await count(page, "#ask-btn, .ask-menu, .ask");
    ok(left === 0 && !/\bAsk\b/.test(await page.textContent("#app")), "client view: no button anywhere", left);
    await leaveClient(page); await page.waitForSelector("#ask-btn");
    ok(statuses().length === asked + 1, "a page opened in client view asks for the status when client view is left", [asked, statuses().length]);
    quiet(errors, "where the button stands");
    await ctx.close();
  }

  // ------------------------------------ the panel: the shell's rules for a panel
  for (const [vw, dev] of [["desk", {}], ["phone", PHONE]]) {
    const N = (s) => "Ask panel " + vw + ": " + s;
    setAsk(true);
    const { ctx, page, errors } = await open(browser, dev);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn");
    const back = () => page.evaluate(() => document.activeElement.id === "ask-btn" && !document.querySelector("#app").inert);
    await show(page);
    const at = await page.evaluate(() => { const b = document.querySelector(".sheet.ask"), r = b.getBoundingClientRect(), f = b.querySelector("footer").getBoundingClientRect(); return { focus: document.activeElement.id || document.activeElement.className, inside: b.contains(document.activeElement), inert: document.querySelector("#app").inert, name: b.getAttribute("role") + b.getAttribute("aria-modal") + b.getAttribute("aria-label"),
      box: [r.left, r.top, r.width, r.height].map(Math.round).join(), foot: Math.round(f.bottom) === innerHeight, small: [...b.querySelectorAll("button, input")].filter((n) => n.getBoundingClientRect().height < 43.5 || n.getBoundingClientRect().width < 43.5).map((n) => n.textContent) }; });
    ok(at.inside && at.inert && at.name === "dialogtrueAsk Delardi AI" && !at.small.length && at.foot, N("the focus goes in, the page behind is shut, 44 px"), at);
    ok((at.focus === "ask-q") === (vw === "desk"), N("the field has the focus with a mouse; on a touch screen the keyboard stays away"), at.focus);
    ok(at.box === (vw === "desk" ? "720,0,560,900" : "0,0,390,844"), N("560 px from the right, the whole screen on a phone"), at.box);
    let out = 0;
    for (const key of ["Tab", "Shift+Tab"]) for (let i = 0; i < 10; i++) { await page.keyboard.press(key); if (!(await page.evaluate(() => !!document.activeElement.closest(".ask")))) out++; }
    ok(out === 0, N("Tab and Shift+Tab go round inside"), out);
    await page.keyboard.press("Escape"); await gone(page); await settle(page); ok(await back(), N("Escape closes it, the focus is on its button again"));
    if (vw === "desk") { await show(page); await page.mouse.click(200, 500); await gone(page); await settle(page); ok(await back(), N("a tap beside it closes it")); }
    await show(page); await page.click(".ask header .btn"); await gone(page); await settle(page); ok(await back(), N("Close closes it"));
    const url = page.url(); await show(page); await page.goBack(); await gone(page); await settle(page);
    ok(page.url() === url && await back(), N("Back closes it and stays on the page"));
    // before the first question
    await show(page);
    const four = await page.$$eval(".ask .ask-ex", (ns) => ns.map((n) => n.textContent));
    const names = [...new Set(MODELS.flatMap((m) => [m.brand, m.collection]))].filter(Boolean);
    ok(four.length === 4 && !names.some((x) => four.join().includes(x)), N("four examples, and none names a brand or a collection"), four);
    ok(four[3] === "What do we have as a gift for a woman under 30 million?", N("the fourth is a gift within a budget"), four);
    ok((await page.textContent(".ask .scroll")).includes("Answers from the Catalogue. It can be wrong: check before you tell a client.") && (await page.textContent(".ask footer")).includes("Do not type or paste client names or phone numbers."), N("it says what it is, and what not to type"));
    holdAsk(true); await page.click(".ask .ask-ex"); await page.waitForSelector(".ask-wait");
    ok(asks().at(-1).question === four[0] && await page.evaluate(() => !!document.activeElement.closest(".ask")) && !(await count(page, ".ask-ex")), N("a tap on an example asks it"));
    holdAsk(false); await answered(page);
    // the page drawn again behind it: the typing, the focus and the cursor stay
    await page.fill("#ask-q", "Zz next"); await page.evaluate(() => { const f = document.querySelector("#ask-q"); f.focus(); f.setSelectionRange(2, 2); window.__f = f; render(); });
    ok(await page.evaluate(() => { const f = document.querySelector("#ask-q"); return f === window.__f && document.activeElement === f && f.selectionStart === 2; }), N("the page drawn again behind it: the field stays as it is"));
    // closed and opened again: the conversation, and what was typed, are there
    await page.keyboard.press("Escape"); await gone(page); await show(page);
    ok(await count(page, ".ask-text") === 1 && await page.inputValue("#ask-q") === "Zz next", N("closed and opened again: the conversation and the typing are there"));
    // another language while it is open
    await page.focus("#ask-q"); await page.evaluate(() => setLang("ru"));
    const ru = await page.evaluate(() => ({ head: document.querySelector(".ask header").textContent, name: document.querySelector(".ask").getAttribute("aria-label"), ph: document.querySelector("#ask-q").placeholder, v: document.querySelector("#ask-q").value, on: document.activeElement.id, foot: document.querySelector(".ask footer").textContent, body: document.querySelector(".ask .scroll").textContent }));
    ok(ru.head === "Спросить Delardi AIНовый вопросЗакрыть" && ru.name === "Спросить Delardi AI" && ru.ph === "Вопрос об изделии" && ru.v === "Zz next" && ru.on === "ask-q" && ru.foot.includes("Спросить") && /Из каталога, 14:05/.test(ru.body) && /Помогло.*Неверно/.test(ru.body), N("Russian while it is open: every word, and the typing and the focus stay"), ru);
    await page.click(".ask footer button[type=submit]"); await answered(page, 2);
    ok(asks().at(-1).lang === "ru" && asks().at(-1).conversation === "zz-talk-" + /\d+$/.exec(asks().length ? await page.evaluate(() => S.ask.conversation) : "0")[0] && asks()[0].conversation === undefined, N("the next question goes in the language on screen, in the same conversation"), asks().at(-1));
    await page.click(".ask header button:has-text('Новый вопрос')");
    ok(await count(page, ".ask-you, .ask-text") === 0 && await count(page, ".ask-ex") === 4 && await page.evaluate(() => !!document.activeElement.closest(".ask") && !S.ask.conversation) && !(await count(page, ".kit-confirm")), N("New question clears the conversation at once"));
    quiet(errors, N("all of it"));
    await ctx.close();
  }

  // ------------------------------------ the answer: text, cards, the way to the list, the words for a client
  {
    setAsk(true);
    const { ctx, page, log, errors } = await open(browser);
    await signedIn(page); await toList(page, "#/list?avail=all"); await page.evaluate(() => scrollTo(0, 700)); await settle(page); await page.waitForSelector("#ask-btn");
    await page.evaluate(() => openAsk("#ask-btn")); await page.waitForSelector(".ask");
    const bad = "<img src=x onerror=\"window.__hit=1\"> <b>Zz</b>";
    setGone([inStock[5].model_id]);
    const want = [sized, other, inStock[5], MODELS.find((m) => m.model_id === "ZZ0001"), ring], f = { availability: "boutique", types: ["ring"], brands: [], price_max_uzs: 150_000_000, category: null, stone_types: [], case_unspecified: false, q: "" };
    const total = handle({ token: "t".repeat(64), action: "list", filter_version: 2, filters: f }, [])[1].total;
    await page.evaluate(() => { window.__said = []; const n = document.querySelector(".ask [aria-live=polite]"); new MutationObserver(() => window.__said.push(n.textContent)).observe(n, { childList: true, characterData: true, subtree: true }); });
    nextAsk({ text: bad, cards: [...want.map((m) => m.model_id), inStock[6].model_id], more: { filters: f, total }, client_text: bad });
    const from = log.length; await send(page, " " + bad + " "); await page.waitForSelector(".ask-card"); await settle(page);
    ok(await page.textContent(".ask-text") === bad && (await page.textContent(".ask-you")).endsWith(bad) && (await page.textContent(".ask-client p")) === bad && !(await count(page, ".ask img[src=x], .ask b")) && !(await page.evaluate(() => window.__hit)), "tags in an answer, in a question and in the words for a client stay words");
    const said1 = await page.evaluate(() => window.__said);
    ok(said1.filter((x) => x.includes("Zz")).length === 1 && said1[0] === "Looking in the Catalogue…" && await count(page, ".ask [aria-live]") === 1, "the answer is announced once", said1);
    const calls = log.slice(from).filter((b) => b.action === "list");
    ok(calls.length === 1 && calls[0].ids.join() === want.map((m) => m.model_id).join(), "the cards are asked of catalogue-api by their ids, five at most", calls);
    const cards = await page.$$eval(".ask-card", (ns) => ns.map((n) => [n.getAttribute("href"), n.textContent.replace(/\u00a0/g, " ")]));
    ok(cards.map((c) => c[0]).join() === want.filter((m) => m !== inStock[5]).map((m) => "#/model/" + m.model_id).join(), "a design the list does not return is left out; the others in the answer's order", cards);
    const price = (n) => String(n).replace(/(\d)(?=(\d{3})+$)/g, "$1 ") + " so'm";
    ok(cards[0][1].includes(sized.model_name || sized.collection || "Ring") && cards[0][1].includes([sized.brand, sized.article, sized.size_keys[0]].join(" · ")) && cards[0][1].includes("from " + price(sized.price_min_uzs)) && cards[0][1].endsWith("In stock"), "a card: the name, brand, reference, size, price and the stock word", cards[0]);
    ok(cards[2][1].endsWith("To order") && cards[2][1].includes("Recommended price 8 000 000 so'm") && cards[3][1].includes("from " + price(ring.price_min_uzs)), "to order says its recommended price; prices that differ say from", [cards[2], cards[3]]);
    // hide amounts
    await page.evaluate(() => { S.hide = true; }); await page.keyboard.press("Escape"); await gone(page); await show(page); await page.waitForSelector(".ask-card"); await settle(page);
    ok(await page.$$eval(".ask-card .ask-price", (ns) => ns.length === 4 && ns.every((n) => n.textContent === "•••")) && !/so'm/.test(await page.textContent(".ask .ask-cards")), "with Hide amounts the cards show dots");
    await page.evaluate(() => { S.hide = false; });
    // sold and hidden between two questions: the word on every card is the one of now
    const was = { in_stock: sized.in_stock, avail_rank: sized.avail_rank };
    Object.assign(sized, { in_stock: false, avail_rank: 3 }); setGone([inStock[5].model_id, other.model_id]);
    nextAsk({ cards: [sized.model_id, other.model_id] }); await send(page); await answered(page, 2); await settle(page);
    const now = await page.$$eval(".ask-card", (ns) => ns.map((n) => n.getAttribute("href").split("/").pop() + ":" + n.querySelector(".stock").textContent));
    ok(now.filter((x) => x === sized.model_id + ":Sold out").length === 2 && !now.join().includes(other.model_id), "a design sold or hidden between two questions: its live word in both answers, no dead card", now);
    Object.assign(sized, was); setGone([]);
    // the way to the list: the same number
    ok(await page.textContent(".ask-more") === `Show all ${total} in the list`, "Show all says the number", await page.textContent(".ask-more"));
    await page.click(".ask-more"); await gone(page); await page.waitForSelector(".count-line"); await page.waitForFunction(() => S.list && S.list.rows);
    ok(await page.evaluate(() => S.list.total) === total && (await said(page, ".count-line")).includes(String(total)), "Show all opens a list of as many", [total, await page.evaluate(() => [S.list.total, location.hash])]);
    await page.goBack(); await page.waitForFunction(() => S.list && S.list.f.availability === "all" && S.list.rows);
    ok(page.url() === PAGE + "#/list?avail=all" && !(await count(page, ".ask")), "Back from there: the list as it was", page.url());
    // a card opens the design page; Back returns to the list and its place; the conversation is still there
    await page.evaluate(() => scrollTo(0, 500)); await settle(page);
    await page.evaluate(() => openAsk("#ask-btn")); await page.waitForSelector(".ask-card"); await settle(page);
    await page.click(".ask-card"); await gone(page); await page.waitForSelector(".mp-top");
    ok(page.url() === PAGE + "#/model/" + sized.model_id, "a tap on a card opens the design page", page.url());
    await show(page); ok(await count(page, ".ask-text") === 2, "the conversation is there on another page"); await page.waitForSelector(".ask-card");
    await settle(page); await page.click(`.ask-card[href="#/model/${sized.model_id}"]`); await gone(page); await settle(page);
    ok(page.url() === PAGE + "#/model/" + sized.model_id, "the card of the design on screen closes the panel");
    await page.click(".mp-back"); await page.waitForSelector(".listbar"); await settle(page);
    ok(page.url() === PAGE + "#/list?avail=all" && await page.evaluate(() => Math.abs(scrollY - 500) < 60), "the design page's way back: the same list at the same place", [page.url(), await page.evaluate(() => scrollY)]);
    // a filter the page's address cannot say: no button that would open another number
    await show(page); await page.click(".ask header button:has-text('New question')");
    nextAsk({ more: { filters: { types: ["zz_unknown"], availability: "all" }, total: 9 } }); await send(page); await answered(page);
    ok(!(await count(page, ".ask-more")), "filters that the list's address cannot carry: no Show all");
    // the words for a client, copied
    await page.evaluate(() => { window.__clip = null; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__clip = t; } } }); });
    nextAsk({ client_text: "Zz a ring for a client." }); await send(page); await answered(page, 2);
    ok((await page.textContent(".ask-client")).startsWith("Text for the client"), "the text for the client has its heading");
    await page.click(".ask-client button:has-text('Copy')");
    ok(await page.evaluate(() => window.__clip) === "Zz a ring for a client." && await page.isVisible("#toast.show"), "Copy copies the text for the client");
    // the line under an answer
    const line = async (a) => { nextAsk(a); const n = await count(page, ".ask-text"); await send(page); await answered(page, n + 1); return page.evaluate(() => { const l = [...document.querySelectorAll(".ask-item")].at(-1), s = l.querySelector(".ask-src"); return [s ? s.textContent : null, l.querySelectorAll(".ask-foot button").length]; }); };
    ok((await line({})).join() === "From the Catalogue, 14:05,2", "the time is the boutique's");
    ok((await line({ status: "missing", facts: ["earring_fastening", "zz_unknown"] })).join() === "Fastening: no entry,2", "a fact without an entry is named, a key without a name is not");
    ok((await line({ status: "unconfirmed", facts: ["total_weight_g", "clasp_type"] })).join() === "Total weight: not confirmed · Clasp: not confirmed,2", "facts not confirmed are named");
    for (const facts of [["zz_unknown"], []]) {
      ok((await line({ status: "unconfirmed", facts })).join() === "Not confirmed,2", "not confirmed, with no fact the page knows: it says so, not that it is from the Catalogue: " + JSON.stringify(facts));
      ok((await line({ status: "missing", facts })).join() === "No entry,2", "no entry, with no fact the page knows: " + JSON.stringify(facts));
    }
    ok((await line({ status: "zz_new" })).join() === ",2", "only an answer that is ok says it is from the Catalogue");
    await page.evaluate(() => setLang("ru"));
    const ruSrc = await page.$$eval(".ask-src", (ns) => ns.map((n) => n.textContent));
    ok(["Не подтверждено", "Нет данных"].every((w) => ruSrc.filter((x) => x === w).length === 2), "in Russian too", ruSrc);
    await page.evaluate(() => setLang("en"));
    ok((await line({ status: "declined" })).join() === ",0", "a question it does not answer has no source and asks for no opinion");
    ok((await line({ status: "unchecked" })).join() === ",2", "an answer that was not checked does not say it is from the Catalogue");
    quiet(errors, "the answer");
    await ctx.close();
  }

  // ------------------------------------ the versions of a design; a card's list that fails
  {
    setAsk(true); setFolds("on"); setHeld("new");
    const { ctx, page, errors } = await open(browser);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn"); await show(page);
    nextAsk({ cards: ["FA901#.05.3W", "HD0002"] }); await send(page); await page.waitForSelector(".ask-card"); await settle(page);
    const t = await page.$$eval(".ask-card", (ns) => ns.map((n) => n.textContent.replace(/\u00a0/g, " ")));
    ok(t[0].includes("FA901#.05.3W") && t[0].includes("60 000 000 so'm") && !t[0].includes("from") && t[1].endsWith("Reserved"), "a version's card has its own reference and price; a held design says why to staff", t);
    const down = (r) => (JSON.parse(r.request().postData()).action === "list" ? r.fulfill({ status: 500, contentType: "application/json", headers: CORS, body: JSON.stringify({ error: "Zz resting." }) }) : r.fallback());
    const state = () => page.evaluate(() => ({ text: document.querySelectorAll(".ask-text").length, cards: document.querySelectorAll(".ask-card").length, panels: document.querySelectorAll(".ask-cards .err-panel").length, words: document.querySelectorAll(".ask-cards :is(.stock, .ask-price)").length }));
    const failed = () => page.waitForFunction(() => document.querySelector(".ask-cards .err-panel"));
    await page.route(API, down); nextAsk({ cards: ["HD0001"] }); await send(page); await failed(); await settle(page);
    let st = await state();
    ok(st.text === 2 && st.cards === 0 && st.words === 0 && st.panels === 2, "a refresh that fails: the answers stand, no old price or stock word stays, and it says so", st);
    await send(page, "Zz no cards"); await answered(page, 3); await settle(page);
    ok((await state()).panels === 2, "an answer without cards has no error of its own", await state());
    // Try again with the keyboard: the focus does not fall to the page
    await page.unroute(API, down); await page.focus(".ask-cards .err-panel .btn"); await page.keyboard.press("Enter"); await page.waitForFunction(() => document.querySelectorAll(".ask-card").length === 3); await settle(page);
    st = await state();
    ok(st.panels === 0 && st.words === 6, "Try again brings them", st);
    ok(await page.evaluate(() => document.activeElement === document.querySelector(".ask-cards a")), "and the focus is on the first card", await page.evaluate(() => document.activeElement.tagName));
    // opened again while the list fails: a piece sold meanwhile does not go on saying In stock
    await page.keyboard.press("Escape"); await gone(page); await page.route(API, down); await show(page); await failed(); await settle(page);
    st = await state();
    ok(st.cards === 0 && st.words === 0 && st.panels === 2 && !/In stock|Reserved|so'm/.test(await page.textContent(".ask .scroll")), "opened again and the list fails: no old price or stock word, Try again instead", st);
    await page.focus(".ask-cards .err-panel .btn"); await page.keyboard.press("Enter"); await failed(); await settle(page);
    st = await state();
    ok(st.words === 0 && st.panels === 2 && await page.evaluate(() => !!document.activeElement.closest(".ask")), "Try again that fails too: still no old word, the focus stays in the panel", [st, await page.evaluate(() => document.activeElement.tagName)]);
    await page.unroute(API, down);
    quiet(errors, "versions");
    await ctx.close(); setFolds(false); setHeld(false);
  }

  // ------------------------------------ while the cards of an earlier answer are asked again: no old price, no old stock word
  {
    setAsk(true);
    const { ctx, page, errors } = await open(browser);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn"); await show(page);
    nextAsk({ cards: [sized.model_id, other.model_id] }); await send(page); await page.waitForSelector(".ask-card .stock"); await settle(page);
    const look = () => page.evaluate(() => [...document.querySelector(".ask-item").querySelectorAll(".ask-card")].map((n) => ({ name: n.querySelector(".ask-nm").textContent, photo: n.querySelector(".ask-ph").innerHTML, words: n.querySelectorAll(".stock, .ask-price").length, wait: n.querySelectorAll(".skel").length, h: Math.round(n.getBoundingClientRect().height), text: n.textContent })));
    const same = (a, b) => a.length === 2 && a.every((x, i) => x.name === b[i].name && x.photo === b[i].photo && x.h === b[i].h), quietly = (a) => a.every((x) => x.words === 0 && x.wait === 1 && !/In stock|Sold out|so'm/.test(x.text));
    let free, gate; const hold = () => { gate = new Promise((r) => { free = r; }); };
    const slow = async (r) => { if (JSON.parse(r.request().postData()).ids) await gate; return r.fallback(); };
    await page.route(API, slow);
    const before = await look();
    // opened again; the piece was sold meanwhile
    hold(); await page.keyboard.press("Escape"); await gone(page); await show(page); await settle(page);
    let l = await look(); ok(same(l, before) && quietly(l), "opened again, the list on its way: the photo and the name stay, no old price or stock word", l);
    const was = { in_stock: sized.in_stock, avail_rank: sized.avail_rank }; Object.assign(sized, { in_stock: false, avail_rank: 3 });
    await page.focus(".ask-card"); await page.evaluate(() => { window.__card = document.activeElement; setLang("ru"); setLang("en"); }); l = await look();
    ok(quietly(l), "another language meanwhile: still none", l);
    await page.focus(".ask-card"); await page.evaluate(() => { window.__card = document.activeElement; });
    free(); await page.waitForSelector(".ask-card .stock"); await settle(page); l = await look();
    ok(l[0].text.endsWith("Sold out") && l[1].text === before[1].text && l.every((x) => !x.wait), "they come back with the answer, as they are now", l);
    ok(await page.evaluate(() => document.activeElement === window.__card), "the card with the focus is the same one");
    Object.assign(sized, was);
    // a new answer asks for all the cards again
    hold(); nextAsk({ cards: [ring.model_id] }); await send(page, "Zz two"); await answered(page, 2); await settle(page);
    l = await look(); ok(same(l, before) && quietly(l), "a new answer: the cards of the earlier one wait too", l);
    free(); await page.waitForFunction(() => document.querySelectorAll(".ask-card .stock").length === 3); l = await look();
    ok(JSON.stringify(l) === JSON.stringify(before), "and are whole again with it", l);
    // closed while they are on their way, and opened when they have come
    hold(); await page.keyboard.press("Escape"); await gone(page); await show(page); await page.keyboard.press("Escape"); await gone(page); free(); await page.waitForTimeout(200);
    await show(page); await page.waitForSelector(".ask-card .stock"); await settle(page); l = await look();
    ok(l.every((x) => x.words && !x.wait), "closed meanwhile: nothing stays waiting", l);
    await page.unroute(API, slow);
    quiet(errors, "cards asked again");
    await ctx.close();
  }

  // ------------------------------------ an answer that comes too late
  {
    setAsk(true);
    const { ctx, page, log, errors } = await open(browser);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn");
    const start = async () => { holdAsk(true); nextAsk({ text: "Zz late answer", cards: [sized.model_id] }); await show(page); await send(page); await page.waitForSelector(".ask-wait"); };
    const late = async () => { const n = log.filter((b) => b.action === "list").length; holdAsk(false); await page.waitForTimeout(300); return log.filter((b) => b.action === "list").length - n; };
    const nothing = async () => !(await page.content()).includes("Zz late answer") && !(await count(page, ".ask-you, .ask-card, #toast.show.err")) && await page.evaluate(() => !S.ask.items.length && !S.ask.conversation && !S.ask.asking);
    await start(); await page.click(".ask header button:has-text('New question')"); const a = await late();
    ok(await nothing() && a === 0 && await count(page, ".ask-ex") === 4, "New question while an answer is on its way: it is dropped");
    await send(page, "Zz after"); await answered(page); ok(asks().at(-1).conversation === undefined, "and the next question starts a conversation of its own");
    await page.keyboard.press("Escape"); await gone(page); await page.evaluate(() => askDrop());
    await start(); await page.evaluate(() => setClient(true)); const b = await late();
    ok(await nothing() && b === 0 && !(await count(page, ".ask, #ask-btn")), "client view while an answer is on its way: the panel is closed, nothing is drawn");
    await leaveClient(page); await page.waitForSelector("#ask-btn"); await show(page);
    ok(await nothing() && await count(page, ".ask-ex") === 4 && await page.inputValue("#ask-q") === "", "client view left: the conversation is gone"); await page.keyboard.press("Escape"); await gone(page);
    await start(); await page.evaluate(() => lockDown()); const c = await late();
    ok(await nothing() && c === 0 && await page.evaluate(() => S.locked && !S.panel && !document.querySelector("#layer").children.length && !S.ask.on), "Lock while an answer is on its way: nothing is drawn, nothing is kept");
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn");
    // the panel closed meanwhile: the answer is there when it is opened again
    await start(); await page.keyboard.press("Escape"); await gone(page); await late();
    ok(!(await count(page, ".ask, #toast.show")) && !(await page.textContent("body")).includes("Zz late"), "the panel closed while an answer is on its way: nothing is drawn over the page");
    await show(page); await page.waitForSelector(".ask-card"); ok(await page.textContent(".ask-text") === "Zz late answer", "and it is there when the panel is opened again");
    // cards still on their way at New question
    let free; const gate = new Promise((r) => { free = r; });
    const slow = async (r) => { if (JSON.parse(r.request().postData()).ids) await gate; return r.fallback(); };
    await page.route(API, slow); nextAsk({ cards: [other.model_id] }); await send(page); await answered(page, 2);
    await page.click(".ask header button:has-text('New question')"); free(); await page.waitForTimeout(250);
    ok(!(await count(page, ".ask-card, .ask-item")), "cards that come after New question are dropped");
    await page.unroute(API, slow);
    quiet(errors, "late answers");
    await ctx.close();
  }

  // ------------------------------------ what does not go well
  {
    setAsk(true);
    const { ctx, page, errors } = await open(browser);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn"); await show(page);
    // a double tap, and Enter while it waits: one question
    holdAsk(true); await page.fill("#ask-q", T);
    await page.evaluate(() => { const b = document.querySelector(".ask footer button[type=submit]"); b.click(); b.click(); });
    await page.waitForSelector(".ask-wait"); await page.focus("#ask-q"); await page.keyboard.press("Enter"); await settle(page);
    ok(asks().length === 1 && askWaiting() === 1 && await page.textContent(".ask-wait") === "Looking in the Catalogue…", "a double tap asks once, and it says that it is looking", asks().length);
    askGo(); await answered(page); holdAsk(false);
    await page.fill("#ask-q", "   "); await page.keyboard.press("Enter"); await settle(page); ok(asks().length === 1, "an empty question is not sent");
    ok(await page.getAttribute("#ask-q", "maxlength") === "500", "a question has 500 characters at most");
    // a client's message that is longer: the field keeps 500 characters of it, and says so until something is typed
    const paste = async (text) => { await page.evaluate((t) => { const n = document.createElement("textarea"); n.id = "zz-src"; n.value = t; document.querySelector(".ask").append(n); n.select(); }, text);
      await page.keyboard.press("Control+C"); await page.evaluate(() => document.querySelector("#zz-src").remove()); await page.fill("#ask-q", ""); await page.focus("#ask-q"); await page.keyboard.press("Control+V"); await settle(page); };
    const CUT = "The question can be at most 500 characters. The rest was left out.";
    await paste("Zz ".repeat(200)); ok((await page.inputValue("#ask-q")).length === 500 && await page.textContent(".ask-fail [role=alert]") === CUT, "a longer paste is cut, and it says so", await page.textContent(".ask-fail"));
    await page.evaluate(() => setLang("ru")); ok(await page.textContent(".ask-fail") === "Вопрос: не больше 500 знаков. Остальное не вошло.", "in Russian too", await page.textContent(".ask-fail")); await page.evaluate(() => setLang("en"));
    await page.focus("#ask-q"); await page.keyboard.press("Backspace"); ok(await page.textContent(".ask-fail") === "", "typing takes the words away");
    await paste("z".repeat(500)); ok((await page.inputValue("#ask-q")).length === 500 && await page.textContent(".ask-fail") === "", "a paste of 500 characters is whole");
    await paste("   " + "z".repeat(500)); ok((await page.inputValue("#ask-q")).length === 500 && await page.textContent(".ask-fail") === CUT, "spaces before it count too: its end was left out", await page.textContent(".ask-fail"));
    const NO = "No answer came. Your question is still here. Try again.", LIMIT = "You have reached today's limit. The search and filters work as usual.";
    const fails = async (name, answer, text) => {
      nextAsk(answer); await send(page); await page.waitForSelector(".ask .err-panel");
      ok(await page.textContent(".ask .err-panel") === text && await page.inputValue("#ask-q") === T && await count(page, ".ask-item") === 1 && !(await count(page, ".ask-wait")), name + ": it says so and the question is still in the field", await page.textContent(".ask .err-panel"));
    };
    await fails("too slow", [504, { error: "Slow.", code: "slow" }], NO);
    await fails("the answering service is down", [502, { error: "Claude.", code: "claude" }], NO);
    await fails("an answer without words", [200, { id: "x" }], NO);
    await fails("the day's limit", [429, { error: "Limit.", code: "limit" }], LIMIT);
    await page.evaluate(() => setLang("ru"));
    ok(await page.textContent(".ask .err-panel") === "На сегодня лимит исчерпан. Поиск и фильтры работают как обычно." && await page.inputValue("#ask-q") === T, "in Russian too");
    await page.evaluate(() => setLang("en"));
    const cut = (r) => (JSON.parse(r.request().postData()).action === "ask" ? r.abort("internetdisconnected") : r.fallback());
    await page.route(ASK_API, cut); await send(page); await page.waitForFunction((t) => (document.querySelector(".ask .err-panel") || {}).textContent === t, NO);
    ok(await page.inputValue("#ask-q") === T, "no line: the question stays"); await page.unroute(ASK_API, cut);
    // no answer in time: cut (50 s, shorter here)
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 300; }); holdAsk(true); await send(page); await page.waitForSelector(".ask-wait"); await page.waitForSelector(".ask .err-panel");
    ok(await page.textContent(".ask .err-panel") === NO, "an answer that does not come in time is not waited for"); holdAsk(false); await page.evaluate(() => { delete window.__API_TIMEOUT_MS; });
    await settle(page); await page.click(".ask footer button[type=submit]"); await answered(page, 2);
    ok(!(await count(page, ".ask .err-panel")) && await page.inputValue("#ask-q") === "", "asked again, it goes");
    // a failed first question: the examples are there again
    await page.click(".ask header button:has-text('New question')"); nextAsk([502, { code: "claude" }]); await send(page); await page.waitForSelector(".ask .err-panel");
    ok(await count(page, ".ask-ex") === 4, "a first question that failed: the examples are back");
    // an example that fails while something is typed: the typing stays, and the failed question can be sent again
    await page.click(".ask header button:has-text('New question')"); await page.fill("#ask-q", "Zz half typed");
    const ex = await page.textContent(".ask-ex"); nextAsk([502, { code: "claude" }]); await page.click(".ask-ex"); await page.waitForSelector(".ask .err-panel");
    ok(await page.inputValue("#ask-q") === "Zz half typed" && (await page.textContent(".ask .err-panel")).includes(NO) && (await page.textContent(".ask .err-panel")).includes(ex) && await count(page, ".ask .err-panel .btn") === 1, "a failed example: the typing stays, the question is still there with Try again", await page.textContent(".ask .err-panel"));
    await page.click(".ask .err-panel .btn"); await answered(page); await settle(page);
    ok(asks().at(-1).question === ex && await page.inputValue("#ask-q") === "Zz half typed" && !(await count(page, ".ask .err-panel")) && await page.evaluate(() => !!document.activeElement.closest(".ask")), "Try again sends that question and leaves the typing", asks().at(-1));
    await page.click(".ask header button:has-text('New question')"); await page.fill("#ask-q", T);
    // switched off meanwhile: the button goes
    const n = statuses().length; nextAsk([503, { error: "Off.", code: "budget" }]);
    const off = (r) => (JSON.parse(r.request().postData()).action === "status" ? r.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: '{"on":false,"left":0}' }) : r.fallback());
    let asked = 0; await page.route(ASK_API, (r) => { if (JSON.parse(r.request().postData()).action === "status") asked++; return off(r); });
    await page.click(".ask footer button[type=submit]"); await page.waitForSelector("#ask-btn", { state: "detached" });
    ok(asked === 1 && statuses().length === n && /Questions are not available now/.test(await page.textContent(".ask .err-panel")) && await page.inputValue("#ask-q") === T, "switched off meanwhile: the status is asked again, the button goes, the panel says so", [asked, await page.textContent(".ask .err-panel")]);
    await page.keyboard.press("Escape"); await gone(page); await settle(page);
    ok(await page.evaluate(() => document.activeElement !== document.body && !document.querySelector("#app").inert) && await count(page, ".cards .card") > 0, "closed: the Catalogue goes on, the focus is on the page");
    await page.unroute(ASK_API, undefined);
    quiet(errors, "what does not go well");
    await ctx.close();
  }
  {
    // the session is over: locked, as after every call
    setAsk(true);
    const { ctx, page, errors } = await open(browser);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn"); await show(page);
    nextAsk([401, { error: "Your session has expired." }]); await send(page); await page.waitForFunction(() => S.locked);
    ok(await page.evaluate(() => !document.querySelector(".ask") && !S.ask.items.length && !localStorage.getItem("cat_session")), "the session is over: the page locks and the conversation is gone");
    quiet(errors, "session over");
    await ctx.close();
  }

  // ------------------------------------ Helpful, Not right
  {
    setAsk(true);
    const { ctx, page, errors } = await open(browser);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn"); await show(page); await send(page); await answered(page);
    const id = await page.evaluate(() => S.ask.items[0].id), pressed = () => page.$$eval(".ask-foot button", (ns) => ns.map((n) => n.getAttribute("aria-pressed")).join());
    await page.evaluate(() => { const b = document.querySelector(".ask-foot button"); b.focus(); b.click(); b.click(); }); await settle(page);
    ok(backs().length === 1 && backs()[0].id === id && backs()[0].helpful === true && await pressed() === "true,false" && await page.evaluate(() => document.activeElement.textContent) === "Helpful", "Helpful goes once, and shows that it was pressed", [backs(), await pressed()]);
    await page.click(".ask-foot button:has-text('Not right')");
    ok((await page.textContent(".ask-wrong label")) === "What is wrong?" && await page.evaluate(() => document.activeElement.matches(".ask-wrong textarea")) && backs().length === 1, "Not right asks what is wrong");
    await page.fill(".ask-wrong textarea", "Zz it is 52"); await page.keyboard.press("Escape"); await gone(page); await show(page);
    ok(await page.inputValue(".ask-wrong textarea") === "Zz it is 52", "what was typed there is kept too");
    // it does not go: the words stay
    const down = (r) => (JSON.parse(r.request().postData()).action === "feedback" ? r.fulfill({ status: 500, contentType: "application/json", headers: CORS, body: "{}" }) : r.fallback());
    await page.route(ASK_API, down); await page.click(".ask-wrong button:has-text('Send')"); await page.waitForSelector(".ask-wrong .err:not(:empty)");
    ok(await page.inputValue(".ask-wrong textarea") === "Zz it is 52" && await pressed() === "true,false", "a remark that did not go stays, and it says so"); await page.unroute(ASK_API, down);
    // an answer to the next question leaves the typing alone
    await page.fill("#ask-q", "Zz two"); await page.keyboard.press("Enter"); await page.focus(".ask-wrong textarea"); await answered(page, 2); await settle(page);
    ok(await page.evaluate(() => document.activeElement.matches(".ask-wrong textarea")), "another answer arriving leaves the focus there");
    await page.click(".ask-wrong button:has-text('Send')"); await page.waitForSelector(".ask-wrong", { state: "detached" });
    ok(backs().at(-1).helpful === false && backs().at(-1).text === "Zz it is 52" && backs().at(-1).id === id && await pressed() === "false,true,false,false" && await page.evaluate(() => document.activeElement.textContent) === "Not right", "what is wrong goes with the answer's number", backs().at(-1));
    // a Helpful that is answered late, after "Not right" was opened: the form stays
    let free; const gate = new Promise((r) => { free = r; });
    const late = async (r) => { if (JSON.parse(r.request().postData()).action === "feedback") await gate; return r.fallback(); };
    await page.route(ASK_API, late);
    const last = page.locator(".ask-item").last();
    await last.locator(".ask-foot button:has-text('Helpful')").click(); await last.locator(".ask-foot button:has-text('Not right')").click();
    await page.keyboard.type("Zz typing"); const sent = backs().length; free(); await page.waitForTimeout(250);
    ok(backs().length === sent + 1 && await count(page, ".ask-wrong textarea") === 1 && await page.evaluate(() => document.activeElement.matches(".ask-wrong textarea") && document.activeElement.value === "Zz typing"), "a late Helpful leaves the Not right form, its words and the focus", [sent, backs().length]);
    await last.locator(".ask-foot button:has-text('Not right')").click(); await page.unroute(ASK_API, late);
    await page.evaluate(() => setLang("ru")); await page.locator(".ask-foot button:has-text('Неверно')").last().click();
    ok(await page.textContent(".ask-wrong label") === "Что неверно?" && (await page.textContent(".ask-wrong button")) === "Отправить", "Russian: Not right", await page.textContent(".ask-wrong"));
    quiet(errors, "Helpful, Not right");
    await ctx.close();
  }

  // ------------------------------------ from a design page it knows the piece on screen
  {
    setAsk(true);
    const { ctx, page, errors } = await open(browser);
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn"); await show(page);
    const plain = await page.$$eval(".ask-ex", (ns) => ns.map((n) => n.textContent)); await send(page); await answered(page);
    ok(!("model_id" in asks()[0]) && !("variant_id" in asks()[0]), "from the list: no piece is named", asks()[0]);
    await page.keyboard.press("Escape"); await gone(page);
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    await page.click(".mp-colour >> nth=1"); await show(page); await send(page); await answered(page, 2);
    ok(asks()[1].model_id === ring.model_id && asks()[1].variant_id === ring.colours[1].variant_id && asks()[1].conversation, "from a design page: the design and the colour on screen, in the same conversation", asks()[1]);
    await page.click(".ask header button:has-text('New question')");
    ok(!plain.some((x) => /reserve/i.test(x)), "no example asks how to reserve", plain);
    const own = await page.$$eval(".ask-ex", (ns) => ns.map((n) => n.textContent));
    ok(own.length === 4 && !own.some((x) => plain.includes(x)) && /this piece/.test(own.join()), "its examples are about the piece on screen", own);
    ok(!ASKED.some((b) => /client|buyer|serial|price/i.test(Object.keys(b).join())), "nothing else goes with a question");
    quiet(errors, "from a design page");
    await ctx.close();
  }

  // ------------------------------------ design A, the panel, the card of design B, and Back twice
  {
    setAsk(true);
    const { ctx, page, errors } = await open(browser);
    await signedIn(page); await toList(page, "#/list?avail=all"); await page.waitForSelector("#ask-btn");
    await page.click(`.cards .card[href="#/model/${ring.model_id}"]`); await page.waitForSelector(".mp-top");
    const a = page.url(); nextAsk({ cards: [sized.model_id] }); await show(page); await send(page); await page.waitForSelector(".ask-card"); await settle(page);
    await page.click(".ask-card"); await gone(page); await page.waitForFunction((id) => S.model && S.model.data && S.model.data.model.model_id === id, sized.model_id); await settle(page);
    ok(page.url() === PAGE + "#/model/" + sized.model_id, "from design A the card opens design B", page.url());
    await page.goBack(); await page.waitForFunction((id) => S.curView === "model" && S.model.data && S.model.data.model.model_id === id, ring.model_id); await settle(page);
    ok(page.url() === a && !(await count(page, ".ask")), "Back: design A, the panel closed", page.url());
    await page.goBack(); await page.waitForSelector(".listbar"); await settle(page);
    ok(page.url() === PAGE + "#/list?avail=all" && !(await count(page, ".ask, .mp-top")), "Back again: the list", page.url());
    quiet(errors, "Back from a card");
    await ctx.close();
  }

  // ------------------------------------ the keyboard on a phone: the panel is as tall as what is left of the screen
  {
    setAsk(true);
    const init = () => { const vv = new EventTarget(); Object.assign(vv, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, pageTop: 0, scale: 1 }); Object.defineProperty(window, "visualViewport", { value: vv }); };
    const { ctx, page, errors } = await open(browser, { ...PHONE, init });
    await signedIn(page); await toList(page); await page.waitForSelector("#ask-btn"); await show(page); await send(page); await answered(page);
    const kb = (h, top) => page.evaluate(([h, t]) => { Object.assign(visualViewport, { height: h, offsetTop: t }); visualViewport.dispatchEvent(new Event("resize")); visualViewport.dispatchEvent(new Event("scroll")); }, [h, top]);
    const box = () => page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return [r(".ask").top, r(".ask").bottom, r("#ask-q").bottom, r(".ask .scroll").height].map(Math.round); });
    await page.focus("#ask-q"); await kb(500, 60); const up = await box();
    ok(up[0] === 60 && up[1] === 560 && up[2] <= 560 && up[3] > 200, "the keyboard is up: the head, the answers and the field stand above it", up);
    await kb(190, 0); const low = await box(); ok(low[1] === 190 && low[2] <= 190, "a phone on its side with the keyboard up: the field is still seen", low);
    await kb(844, 0); const down = await box(); ok(down[0] === 0 && down[1] === 844, "and the whole screen again when it goes", down);
    await page.click(".ask-foot button >> nth=1"); await send(page, "Zz two"); await answered(page, 2); await page.locator(".ask-wrong textarea").first().focus(); await kb(400, 0);
    ok(await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), s = document.querySelector(".ask .scroll").getBoundingClientRect(); return document.activeElement.tagName === "TEXTAREA" && r.top >= s.top - 1 && r.bottom <= s.bottom + 1; }), "typing what is wrong with the keyboard up: that field is seen");
    quiet(errors, "the keyboard");
    await ctx.close();
  }

  // ------------------------------------ every width, both languages
  {
    setAsk(true);
    const { ctx, page, errors } = await open(browser);
    await signedIn(page);
    await page.evaluate((ids) => { S.cart = ids.map((m) => ({ m, v: null })); cartSave(); }, MODELS.slice(0, 2).map((m) => m.model_id));
    for (const lang of ["en", "ru"]) {
      await page.setViewportSize({ width: 1280, height: 900 }); await page.goto(PAGE + "#/"); await page.evaluate((l) => setLang(l), lang);
      for (const [w, rows] of [[360], [390], [599], [600, lang === "ru" ? 3 : 2], [744, 2], [768, 2], [810, 2], [1024, 1], [1100, 1], [1180, 1], [1280, 1], [1500, 1], [1850, 1]]) {
        await page.setViewportSize({ width: w, height: 900 }); await toList(page, "#/list?avail=boutique&type=ring"); await page.waitForSelector("#ask-btn"); await settle(page);
        const g = await page.evaluate(() => { const ps = [...document.querySelectorAll(".listbar :is(h1, input, button, a)")].filter((n) => n.getClientRects().length), rs = ps.map((n) => n.getBoundingClientRect()), mid = (r) => (r.top + r.bottom) / 2;
          let eye = true; rs.forEach((r, i) => { if (i && (Math.abs(mid(r) - mid(rs[i - 1])) < 20 ? r.left < rs[i - 1].left : r.top < rs[i - 1].top)) eye = false; });
          const a = document.querySelector("#ask-btn").getBoundingClientRect(), c = document.querySelector(".scope-tools .client-on").getBoundingClientRect();
          return { rows: new Set(rs.map((r) => Math.round(mid(r) / 20))).size, eye, cut: ps.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.id || n.className), sw: document.documentElement.scrollWidth <= innerWidth, beside: Math.abs(a.top - c.top) < 2 && c.left - a.right < 16 }; });
        ok(g.sw && g.eye && !g.cut.length && g.beside && g.rows <= (rows || 4), `the row above the grid with Ask ${lang} ${w}: one after the other, beside client view, nothing cut or sideways`, g);
        await show(page); await page.evaluate(() => askDrop());
        nextAsk({ text: "Zz " + "очень длинный ответ со словами ".repeat(6) + "Z".repeat(90), cards: [sized.model_id, "ZZ0001", ring.model_id], client_text: "Zz ".repeat(60), more: { filters: { types: ["ring"] }, total: 1234 }, status: "unconfirmed", facts: ["total_weight_g", "centre_stone_carat", "chain_or_bracelet_length_cm"] });
        await send(page, "Zz " + "W".repeat(120)); await page.waitForSelector(".ask-card"); await page.click(".ask-foot button >> nth=1"); await settle(page);
        const p = await page.evaluate(() => { const b = document.querySelector(".ask"), vis = [...b.querySelectorAll("*")].filter((n) => n.getClientRects().length && !n.matches(".sr-only") && !n.closest("svg")), R = b.getBoundingClientRect();
          return { sw: document.documentElement.scrollWidth <= innerWidth && [b, ...vis].every((n) => n.scrollWidth <= n.clientWidth + 1 || getComputedStyle(n).display === "inline" || n.matches("input")), out: vis.filter((n) => { const r = n.getBoundingClientRect(); return r.right > R.right + 0.5 || r.left < R.left - 0.5; }).map((n) => n.className || n.tagName),
            small: [...b.querySelectorAll("button, a, input, textarea")].filter((n) => n.getBoundingClientRect().height < 43.5 || n.getBoundingClientRect().width < 43.5).map((n) => n.textContent), tiny: vis.filter((n) => parseFloat(getComputedStyle(n).fontSize) < 11).length, round: vis.filter((n) => getComputedStyle(n).borderTopLeftRadius !== "0px" || getComputedStyle(n).boxShadow !== "none").length }; });
        ok(p.sw && !p.out.length && !p.small.length && !p.tiny && !p.round, `the panel ${lang} ${w}: nothing sideways, 44 px, square`, p);
        if (lang === "ru") { const words = await page.evaluate(() => [...document.querySelectorAll(".ask :is(h2, button, label, .lbl, .ask-src, .ask-note)")].map((n) => n.textContent).join(" ")); ok(!/[a-z]{3}/i.test(words.replace(/Delardi AI/g, "")), `Russian ${w}: no English word left`, words); }
        await page.keyboard.press("Escape"); await gone(page);
      }
    }
    quiet(errors, "every width");
    await ctx.close();
  }
  setAsk(false);
};
