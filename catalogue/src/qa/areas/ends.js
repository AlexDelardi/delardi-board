// Every wait has an end, and the catalogue catches up when the line is back (25 Dec 2026, slice 6.7): a request without an answer
// is cut after 20 seconds, and a save that was cut is never called "not saved"; what failed is read again when the browser says
// that the line is back, the start page too; the days are the boutique's; no long dash between sentences.
//   node qa/test.js ends
const { ok, open, unlock, count, settle, openFilters, menuSwitch, PAGE, API, MODELS, handle, signIn, setHeld, setPieces, pieceAt } = require("../page");

const SLOW = { en: "The server did not answer. Try again.", ru: "Сервер не ответил. Попробуйте ещё раз." };
const LINE = "No connection. Check the Wi-Fi and try again.";
// The page with a hand on its answers. st.on(body): nothing: answered; "never": done by the service, never answered; "lost": it does not arrive.
async function start(browser, o = {}) {
  const s = await open(browser, o), st = { on: null, n: {} };
  s.page.setDefaultTimeout(6000);
  await s.page.route(API, async (r) => {
    let b = {};
    try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* the preflight */ }
    if (!b.action) return r.fallback();
    st.n[b.action] = (st.n[b.action] || 0) + 1;
    const how = st.on && st.on(b);
    if (how === "lost") return r.abort("internetdisconnected");
    if (how === "never") { handle(b, s.log); return null; }
    return r.fallback();
  });
  await unlock(s.page);
  return { ...s, st, limit: (ms) => s.page.evaluate((x) => { window.__API_TIMEOUT_MS = x; }, ms), lang: (l) => s.page.evaluate((x) => { if (LANG !== x) setLang(x); }, l) };
}
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 4000 }).then(() => true, () => false);
const text = (page, sel) => page.evaluate((q) => { const n = document.querySelector(q); return n ? n.innerText.replace(/\s+/g, " ").trim() : ""; }, sel);
const at = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); };
const online = (page) => page.evaluate(() => window.dispatchEvent(new Event("online")));
const cards = (page) => until(page, () => !!document.querySelector("#main .card") && !document.querySelector("#main .err-panel, #main .skel"));
const panel = (page, words) => until(page, (w) => [...document.querySelectorAll("#main .err-panel")].some((n) => n.innerText.includes(w)), words);
const group = async (name, fn) => { try { await fn(); } catch (e) { ok(false, name + " (ran to the end)", String(e.message).split("\n")[0]); } };
const lists = (b) => b.action === "list";

module.exports = async (browser) => {
  const A = MODELS.find((m) => m.in_stock), B = MODELS.filter((m) => m.in_stock)[1];

  for (const lang of ["en", "ru"]) await group("ends: reads " + lang, async () => {
    const x = await start(browser), { page, st, ctx, errors } = x, N = `no answer, ${lang}: `;
    await x.lang(lang); await x.limit(300);
    st.on = (b) => (lists(b) ? "never" : null); await at(page, "#/list?avail=all");
    ok(await panel(page, SLOW[lang]) && await count(page, "#main .err-panel button") === 1, N + "the list says so and offers Try again", await text(page, "#main"));
    ok(await count(page, ".netbar") === 0, N + "that is not a lost line: no band");
    st.on = null; await page.click("#main .err-panel button"); ok(await cards(page), N + "Try again brings the list");
    st.on = (b) => (lists(b) ? "never" : null);
    if (await page.$("#show-more")) { await page.click("#show-more"); ok(await until(page, () => { const b = document.querySelector("#show-more"); return !!b && b.textContent !== "…" && !b.getAttribute("aria-disabled"); }) && (await text(page, "#toast")).includes(SLOW[lang]), N + "Show more has its button back and says why", await text(page, "#toast")); }
    st.on = (b) => (b.action === "facets" ? "never" : null); await page.click(".listbar .btn:has-text('" + (lang === "ru" ? "Фильтры" : "Filters") + "')");
    ok(await until(page, () => S.sheetState === "error"), N + "the filters' count ends", await page.evaluate(() => S.sheetState));
    await page.keyboard.press("Escape"); await settle(page);
    st.on = (b) => (b.action === "model" ? "never" : null); await at(page, "#/model/" + A.model_id);
    ok(await panel(page, SLOW[lang]), N + "a design says so", await text(page, "#main"));
    await at(page, "#/selection?p=" + B.model_id);
    ok(await until(page, (w) => document.querySelector("#main").innerText.includes(w), SLOW[lang]), N + "a piece of a selection says so", await text(page, "#main"));
    ok(await count(page, ".netbar") === 0 && errors.length === 0, N + "no band, no script errors", errors);
    await ctx.close();
  });

  await group("ends: saves", async () => {
    const x = await start(browser), { page, st, ctx, errors } = x;
    await at(page, "#/model/" + A.model_id); await page.waitForSelector(".mp-top");
    for (const [lang, said] of [["en", "No answer came: the report may or may not be in. You can send it again."], ["ru", "Ответа нет: замечание, возможно, отправлено, возможно, нет. Можно отправить ещё раз."]]) {
      await x.lang(lang); await x.limit(300); st.on = (b) => (b.action === "report_create" ? "never" : null);
      await page.click("#report-btn"); await page.fill("#rep-msg", "Zz never answered"); await page.click(".sheet.report button[type=submit]");
      const up = await until(page, () => !!document.querySelector(".sheet.report .err-panel"));
      ok(up && (await text(page, ".sheet.report .err-panel")) === said && await page.inputValue("#rep-msg") === "Zz never answered" && !(await page.getAttribute(".sheet.report button[type=submit]", "aria-disabled")), `a report without an answer, ${lang}: it may be in, the words stay, the button is back`, await text(page, ".sheet.report .err-panel"));
      if (lang === "en") { await x.lang("ru"); ok((await text(page, ".sheet.report .err-panel")).startsWith("Ответа нет: замечание, возможно, отправлено"), "a report without an answer: said in the other language at once", await text(page, ".sheet.report .err-panel")); await x.lang("en"); }
      st.on = null; await page.click(".sheet.report button[type=submit]"); await page.waitForSelector(".sheet.report", { state: "detached" });
    }
    await x.lang("en"); st.on = (b) => (b.action === "report_create" ? "never" : null); await page.click("#report-btn"); await page.fill("#rep-msg", "Zz left"); await page.click(".sheet.report button[type=submit]");
    await page.evaluate(() => S.panel.close(true, "sent")); await until(page, () => /may or may not/.test(document.querySelector("#toast").textContent));
    ok((await text(page, "#toast")).includes("No answer came: the report may or may not be in."), "a report without an answer, the panel was left: the same is said", await text(page, "#toast"));
    ok(errors.length === 0, "reports without an answer: no script errors", errors);
    await ctx.close();
  });

  await group("ends: a label without an answer", async () => {
    setHeld("new"); setPieces(true);
    for (const [lang, button, said] of [["en", "Reserve", "No answer came: the label may or may not be saved. Look at the piece before you try again."], ["ru", "В резерв", "Ответа нет: отметка, возможно, сохранена, возможно, нет. Посмотрите на изделие, прежде чем повторять."]]) {
      Object.assign(pieceAt("HS-7"), { state: "in_stock", until: null, note: null });
      const x = await start(browser), { page, st, ctx, errors } = x;
      await x.lang(lang); await at(page, "#/model/HD0005"); await page.waitForSelector(".piece"); await x.limit(400); st.on = (b) => (b.action === "set_piece_state" ? "never" : null);
      await page.click(".piece button:has-text('" + button + "')"); await page.fill("#pc-note", "Zz typed"); await page.click(".piece-form footer .btn.primary");
      await until(page, () => !!document.querySelector(".piece-form .err-panel"));
      ok((await text(page, ".piece-form .err-panel")) === said && await page.inputValue("#pc-note") === "Zz typed" && pieceAt("HS-7").state === "reserved", `a label without an answer, ${lang}: it may be saved, what was typed stays`, await text(page, ".piece-form .err-panel"));
      ok(await until(page, () => document.querySelector(".piece .stock") && !document.querySelector(".piece .stock.in")) && /Reserved|В резерве/.test(await text(page, ".piece")), `a label without an answer, ${lang}: the page behind shows the piece as it is now`, await text(page, ".piece"));
      ok(errors.length === 0, "a label without an answer: no script errors", errors);
      await ctx.close();
    }
    setPieces(false); setHeld(null);
  });

  await group("ends: 20 seconds", async () => {
    const { ctx, page, st } = await start(browser);
    await page.clock.install(); st.on = (b) => (lists(b) ? "never" : null); await at(page, "#/list?avail=all"); await page.waitForTimeout(100);
    await page.clock.runFor(19000); const early = await count(page, "#main .err-panel"); await page.clock.runFor(1500); await page.waitForTimeout(100);
    ok(early === 0 && await count(page, "#main .err-panel") === 1, "the list still waits at 19 seconds and has ended at 20.5", early);
    await ctx.close();
  });

  // ------------------------------------------------ the line is back
  await group("ends: the line is back, the list and a design", async () => {
    for (const [what, hash, lost] of [["the list", "#/list?avail=all", lists], ["a design", "#/model/" + A.model_id, (b) => b.action === "model"]]) {
      const { ctx, page, st, errors } = await start(browser), N = `the line is back, ${what}: `;
      st.on = (b) => (lost(b) ? "lost" : null); await at(page, hash);
      ok(await panel(page, LINE) && await count(page, ".netbar") === 1, N + "while it is away the panel and the band say so");
      st.on = null; await online(page);
      ok(await until(page, () => !!document.querySelector("#main .card, .mp-top") && !document.querySelector("#main .err-panel")) && await count(page, ".netbar") === 0, N + "it is read by itself, panel and band are gone", await text(page, "#main"));
      const n = JSON.stringify(st.n); await online(page); await page.waitForTimeout(250);
      ok(JSON.stringify(st.n) === n && errors.length === 0, N + "with nothing missing the same word asks for nothing", [n, st.n, errors]);
      await ctx.close();
    }
    // the line is away again before the answer: the panel and the band stay
    const { ctx, page, st } = await start(browser);
    st.on = (b) => (lists(b) ? "lost" : null); await at(page, "#/list?avail=all"); await panel(page, LINE); await online(page); await page.waitForTimeout(300);
    ok(await panel(page, LINE) && await count(page, ".netbar") === 1, "the line is away again at once: the panel and the band are back");
    await ctx.close();
  });
  for (const lang of ["en", "ru"]) await group("ends: the start page " + lang, async () => {
    const W = { en: ["Could not load the new pieces.", "Could not load the designs opened recently.", "Try again"], ru: ["Не удалось загрузить новые изделия.", "Не удалось загрузить недавно открытые модели.", "Повторить"] }[lang];
    const { ctx, page, st, errors, lang: say } = await start(browser), N = `the start page, ${lang}: `;
    await say(lang); await at(page, "#/model/" + A.model_id); await page.waitForSelector(".mp-top");
    const open2 = async () => { await at(page, "#/brands"); await page.waitForTimeout(150); await page.evaluate(() => { S.arrivals = null; S.recent = null; }); await at(page, "#/"); };
    st.on = (b) => (lists(b) ? "lost" : null); await open2();
    ok(await panel(page, W[0]) && await panel(page, W[1]) && await count(page, "#main .skel") === 0, N + "a list that failed says so, nothing waits", await text(page, "#main"));
    st.on = null; await online(page);
    ok(await cards(page) && await count(page, ".netbar") === 0 && await page.evaluate(() => document.querySelectorAll("#main .cards").length) === 2, N + "the line is back: both are there", await text(page, "#main"));
    // Try again by hand, and coming back to the page
    st.on = (b) => (lists(b) ? "lost" : null); await open2(); await panel(page, W[0]); st.on = null; await page.click("#main .err-panel button:has-text('" + W[2] + "')");
    ok(await cards(page), N + "Try again brings both", await text(page, "#main"));
    st.on = (b) => (lists(b) ? "lost" : null); await open2(); await panel(page, W[0]); st.on = null; await at(page, "#/brands"); await page.waitForTimeout(150); await at(page, "#/");
    ok(await cards(page), N + "and so does coming back to it", await text(page, "#main"));
    // no answer in time: the same
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 300; }); st.on = (b) => (lists(b) ? "never" : null); await open2();
    ok(await panel(page, SLOW[lang]) && await count(page, "#main .skel") === 0 && await count(page, ".netbar") === 0, N + "no answer in time: said as well, without the band", await text(page, "#main"));
    ok(errors.length === 0, N + "no script errors", errors);
    await ctx.close();
  });
  await group("ends: the start page fits", async () => {
    for (const w of [360, 768, 1280]) {
      const { ctx, page, st, lang } = await start(browser, { viewport: { width: w, height: 800 }, touch: w < 1000 });
      await lang("ru"); await at(page, "#/brands"); await page.waitForTimeout(100); await page.evaluate(() => { S.arrivals = null; }); st.on = (b) => (lists(b) ? "lost" : null); await at(page, "#/"); await panel(page, "Не удалось");
      const d = await page.evaluate(() => { const b = document.querySelector("#main .err-panel button").getBoundingClientRect(); return { h: b.height, wide: document.documentElement.scrollWidth <= innerWidth }; });
      ok(d.h >= 43.5 && d.wide, `the start page without its new pieces, ${w}: 44 px, nothing sideways`, d);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cat-arrivals-${w}.png`, fullPage: true });
      await ctx.close();
    }
  });
  await group("ends: client view", async () => {
    const { ctx, page, st, errors } = await start(browser);
    await menuSwitch(page, "Show to a client"); await at(page, "#/"); await page.waitForTimeout(200);
    await page.evaluate(() => { S.arrivals = null; S.recent = null; }); st.on = (b) => (lists(b) ? "lost" : null); await page.evaluate(() => route());
    ok(await panel(page, "Could not load the new pieces."), "client view: the new pieces that failed say so in plain words", await text(page, "#main"));
    ok((await text(page, "#main .err-panel")) === "Could not load the new pieces. Try again", "client view: and no more than that", await text(page, "#main .err-panel"));
    st.on = null; await online(page); ok(await cards(page) && await page.evaluate(() => S.client) && errors.length === 0, "client view: and come when the line is back", errors);
    await ctx.close();
  });

  // ------------------------------------------------ days and dashes
  await group("ends: days", async () => {
    for (const tz of ["America/New_York", "Asia/Tokyo"]) {
      const { ctx, page, errors } = await start(browser, { tz, now: "2026-11-17T20:30:00Z" });
      const d = await page.evaluate(() => { const out = {}, m = "2026-11-17T20:30:00.5+00:00"; for (const l of ["en", "ru"]) { setLang(l); out[l] = [fmtDate(m), fmtDateTime(m), fmtDate("2026-11-17"), fmtDate(null), today(), sheetFileName("")].join(" | "); } return out; });
      ok(d.en === "18 Nov 2026 | 18 Nov 2026, 01:30 | 17 Nov 2026 | — | 18 Nov 2026 | Delardi_Selection_18.11.2026.pdf", `days in Tashkent, a device in ${tz}, English`, d.en);
      ok(d.ru === "18 ноя 2026 | 18 ноя 2026, 01:30 | 17 ноя 2026 | — | 18 ноя 2026 | Delardi_Selection_18.11.2026.pdf", `days in Tashkent, a device in ${tz}, Russian`, d.ru);
      ok(errors.length === 0, "days: no script errors", errors);
      await ctx.close();
    }
    // on the screen: who bought it, and the error reports
    const { ctx, page, lang } = await start(browser, { tz: "America/New_York" });
    handle({ action: "report_create", token: signIn("1234").token, model_id: A.model_id, variant_id: null, field_key: null, message: "Zz a day" }, []);
    await lang("ru"); await at(page, "#/reports"); await page.waitForSelector(".rep");
    const got = await page.evaluate(() => { S.reports.rows[0].created_at = "2026-11-17T20:30:00Z"; render(); return document.querySelector(".rep .rep-f").innerText; });
    ok(got.includes("18 ноя 2026, 01:30"), "a report has its day, with the year and the time of the boutique", got);
    const sold = await page.evaluate(async (ids) => { for (const id of ids) { location.hash = "#/model/" + id; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 25)); if (S.model && S.model.id === id && S.model.data) break; } const n = document.querySelector(".b-date"); if (n) return n.textContent; } return null; }, MODELS.filter((m) => m.in_stock).slice(0, 25).map((m) => m.model_id));
    ok(/^\d{1,2} (янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек) \d{4}$/.test(sold || ""), "who bought it: the day as in every tool", sold);
    await ctx.close();
  });
  await group("ends: dashes", async () => {
    const { ctx, page } = await start(browser);
    const bad = await page.evaluate(() => Object.entries(RU).filter(([k, v]) => / — /.test(k + v)).map(([k]) => k));
    ok(bad.length === 0, "no sentence of the page has a long dash in it", bad);
    const net = await page.evaluate(() => { setOffline(true); const en = document.querySelector("#net").textContent; setLang("ru"); setOffline(false); setOffline(true); return [en, document.querySelector("#net").textContent]; });
    ok(net.join(" | ") === "No connection. The catalogue will catch up when it is back. | Нет связи. Каталог обновится, когда она появится.", "the line that is lost, in two sentences", net);
    await ctx.close();
  });
};
