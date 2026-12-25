// The CRM's checks, every wait has an end (25 Dec 2026, slice 6.7): a request without an answer is cut after 20 seconds, the
// workbook after 60, and a save that was cut counts as one without an answer; figures that could not be read again are said
// to be old; Try again shows that it asks. And of the same slice: days in Tashkent, one way out of an empty list, a client who is
// not to be contacted in the Cockpit, no long dash between sentences, a client merged elsewhere while a note is written (also
// into a record that was merged itself), an open client who could not be read again.
// Run by qa/test.js: node qa/test.js ends
"use strict";
const { mock, check, setup, settled, drawerIdle } = require("./lib");

const A = "DLD-0003", H = { "Access-Control-Allow-Origin": "*" };
const SLOW = { en: "The server did not answer. Try again.", ru: "Сервер не ответил. Попробуйте ещё раз." };
// The page with a hand on its answers. st.on(body, n) (n: how often this action was asked): nothing: answered at once; "never": worked out and
// never answered; "lost": it never arrives; "slow": answered after a second.
async function open(browser, opts = {}, vp) {
  const s = await setup(browser, vp || { width: 1280, height: 900 }, opts), st = { on: null, n: {} };
  s.page.setDefaultTimeout(6000);
  await s.page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (r) => {
    const b = r.request().method() === "OPTIONS" ? {} : JSON.parse(r.request().postData() || "{}");
    if (!b.action) return r.fallback();
    const n = st.n[b.action] = (st.n[b.action] || 0) + 1, how = st.on && st.on(b, n);
    if (how === "lost") return r.abort("internetdisconnected");
    const [status, data] = (st.refuse && st.refuse[b.action]) || mock.handle(b);
    if (how === "never") return null;
    if (how === "slow") await new Promise((go) => setTimeout(go, 1000));
    return r.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(data) }).catch(() => {});
  });
  if (!opts.view) await settled(s.page);
  return { ...s, st, limit: (ms) => s.page.evaluate((x) => { window.__API_TIMEOUT_MS = x; }, ms) };
}
const go = async (p, id) => { await p.evaluate((i) => { openCard(i); }, id); await drawerIdle(p); };
const text = (p, sel) => p.evaluate((q) => { const n = document.querySelector(q); return n ? n.innerText.replace(/\s+/g, " ").trim() : ""; }, sel);
const band = (p) => p.evaluate(() => { const n = document.querySelector("#net"); return !!n && !n.hidden; });
const notes = (id, t) => mock.handle({ action: "client", id, token: mock.signIn("demo").token })[1].events.filter((e) => e.action === "note" && e.note === t).length;
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 4000 }).then(() => true, () => false);

module.exports = async (run, browser) => {
  await run("ends 1: a list, a client, the Cockpit and Insights that are never answered", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, st, limit, errors } = await open(browser), N = `no answer, ${lang}: `;
      await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang); await limit(300);
      st.on = (b) => (["clients", "client", "cockpit", "insights"].includes(b.action) ? "never" : null);
      await page.evaluate(() => setFilter({ q: "zz" }));
      const list = await until(page, () => !!document.querySelector("#list-host .err-box"));
      check(N + "the list says so and offers Try again", list && (await text(page, "#list-host .err-box")).includes(SLOW[lang]) && !!(await page.$("#list-host .err-box button")), await text(page, "#list-host"));
      check(N + "that is not a lost line: no band", !(await band(page)));
      st.on = (b) => (["client", "cockpit", "insights"].includes(b.action) ? "never" : null);
      if (list) await page.click("#list-host .err-box button");
      check(N + "Try again brings the list", list && await until(page, () => !!document.querySelector("#list-host tbody tr") && !document.querySelector("#list-host .err-box")));
      await page.evaluate((i) => { openCard(i); }, A);
      check(N + "a client's page says so", await until(page, (t) => document.querySelector("#drawer").innerText.includes(t), SLOW[lang]), await text(page, "#drawer"));
      await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.popping && !S.cardId);
      for (const v of ["cockpit", "insights"]) {
        await page.evaluate((x) => setView(x), v);
        check(N + v + " says so", await until(page, (t) => document.querySelector("main").innerText.includes(t), SLOW[lang]), (await text(page, "main")).slice(0, 200));
      }
      check(N + "no band, no script errors", !(await band(page)) && errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("ends 2: a save that is never answered", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, st, limit, errors } = await open(browser), N = `a save without an answer, ${lang}: `, words = "Zz cut " + lang;
      await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang); await go(page, A); await limit(400);
      st.on = (b, n) => (b.action === "add_note" && n === 1 ? "never" : null);
      await page.click("#drawer .add-note"); await page.fill("#note-text", words); await page.click("#drawer form.editor button[type=submit]");
      await page.waitForTimeout(100);
      check(N + "while it waits the form is busy", await page.evaluate(() => S.busy));
      const free = await until(page, () => !S.busy);
      const d = await page.evaluate(() => ({ off: document.querySelectorAll("#drawer form.editor button:disabled").length, note: (document.querySelector("#note-text") || {}).value, says: document.querySelector("#drawer").innerText, tray: (document.querySelector("#toast-stay") || {}).innerText || "", unsure: Object.keys(S.unsure).join() }));
      check(N + "then the form is free, with its text and the reason", free && d.off === 0 && d.note === words && d.says.includes(SLOW[lang]), JSON.stringify({ ...d, says: d.says.slice(0, 80) }));
      check(N + "nobody is told that it was not saved, and it counts as one without an answer", !/not saved|не сохранено/i.test(d.says + d.tray) && d.unsure === "add_note", d.tray + d.unsure);
      if (free) await page.click("#drawer form.editor button[type=submit]");
      check(N + "Save again finds it: once on the record", await until(page, () => !S.edit && !S.busy) && notes(A, words) === 1 && st.n.add_note === 1 && (await text(page, "#toast")) === (lang === "ru" ? "Уже было сохранено." : "It was already saved."), await text(page, "#toast") + " " + st.n.add_note);
      check(N + "no band, no script errors", !(await band(page)) && errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // the form was left meanwhile, a write without a form, and a new client
    const { ctx, page, st, limit, errors } = await open(browser), N = "a save without an answer, ";
    await go(page, A); await limit(500); st.on = (b) => (["add_note", "client_add"].includes(b.action) ? "never" : null);
    await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz left"); await page.click("#drawer form.editor button[type=submit]");
    await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.popping && !S.cardId);
    check(N + "the client was left: it may or may not be saved", await until(page, () => /DLD-0003: it may or may not be saved/.test((document.querySelector("#toast-stay") || {}).innerText || "")), await text(page, "#toast-stay"));
    await page.evaluate(() => openAddClient()); await page.fill("#add-name", "Zz Without An Answer"); await page.click("#add-ok");
    check(N + "a new client: it may or may not be saved, the form is free", await until(page, () => !S.addBusy && /may or may not be saved/.test((document.querySelector("#add-err") || {}).innerText || "")) && (await page.inputValue("#add-name")) === "Zz Without An Answer" && !(await page.$("#add-ok:disabled")), await text(page, "#add-err"));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("ends 3: 20 seconds, and 60 for the workbook", async () => {
    const { ctx, page, st, errors } = await open(browser);
    st.on = (b) => (["clients", "export"].includes(b.action) ? "never" : null);
    await page.clock.install();
    await page.evaluate(() => { setFilter({ q: "zz" }); }); await page.waitForTimeout(100);
    await page.clock.runFor(19000); const at19 = await page.evaluate(() => S.loading); await page.clock.runFor(1500); await page.waitForTimeout(100);
    check("20 seconds: the list still waits at 19 and has ended at 20.5", at19 && !!(await page.$("#list-host .err-box")), String(at19));
    await page.evaluate(() => openExport()); await page.waitForSelector(".expbox"); await page.click(".expbox [type=submit]"); await page.waitForTimeout(100);
    await page.clock.runFor(59000); const at59 = await page.evaluate(() => S.exp.busy); await page.clock.runFor(1500); await page.waitForTimeout(100);
    check("60 seconds: the workbook still waits at 59 and says at 60.5 that no answer came", at59 && (await text(page, ".expbox .form-err")) === SLOW.en && !(await page.$(".expbox button:disabled")), String(at59) + " " + await text(page, ".expbox"));
    check("the limits: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------- the figures over the list, read again after a lost line
  const figures = (p) => p.evaluate(() => ({ old: /999.?999/.test(document.querySelector("#scoreboard").innerText), says: (document.querySelector("#figures-old:not([hidden])") || { innerText: "" }).innerText.replace(/\s+/g, " ").trim() }));
  const back = async (p) => { await p.evaluate(() => { netDown(); S.stats = { ...S.stats, clients: 999999 }; renderScoreboard(); netUp(true); }); await p.waitForTimeout(100); await until(p, () => reading === null); await p.waitForTimeout(60); };
  await run("ends 4: the line is back and one answer of the reading is lost", async () => {
    for (const lost of ["reference", "stats"]) {
      const { ctx, page, st, errors } = await open(browser), N = `the line is back, ${lost} is lost `;
      let left = 1; st.on = (b) => (b.action === lost && left-- > 0 ? "lost" : null);
      await back(page); let d = await figures(page);
      check(N + "once: asked once more, the figures are new", !d.old && d.says === "" && st.n.stats === 2, JSON.stringify([d, st.n]));
      left = 99; await back(page); d = await figures(page);
      check(N + "twice: the page says that they are old", d.old && d.says === "The figures above the list could not be read again. Try again", JSON.stringify(d));
      const asked = JSON.stringify(st.n); await page.waitForTimeout(400);
      check(N + "twice: then the page rests", JSON.stringify(st.n) === asked, asked + " " + JSON.stringify(st.n));
      await page.evaluate(() => setLang("ru")); d = await figures(page);
      check(N + "twice: in Russian too", d.says === "Цифры над списком не удалось обновить. Повторить", d.says);
      left = 0; st.on = (b) => (b.action === lost ? "slow" : null); await page.click("#figures-old button"); await page.waitForTimeout(150); const asks = await text(page, "#figures-old button");
      check(N + "Try again says that it asks", asks === "Загружаем…", asks); st.on = (b) => (b.action === lost && left-- > 0 ? "lost" : null);
      check(N + "Try again brings them, the line goes", await until(page, () => !document.querySelector("#figures-old:not([hidden])")) && !(await figures(page)).old);
      left = 99; await page.evaluate(() => refreshBehind()); await until(page, () => !S.loading); const said = (await figures(page)).says; left = 0;
      await page.evaluate(() => setFilter({ q: "zz" }));
      check(N + "the next list that comes brings them too", said !== "" && await until(page, () => !document.querySelector("#figures-old:not([hidden])")), said);
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    for (const w of [360, 768, 1280]) {
      const { ctx, page, st } = await open(browser, {}, { width: w, height: 800 });
      st.on = (b) => (b.action === "stats" ? "lost" : null); await page.evaluate(() => setLang("ru")); await back(page);
      const box = await page.evaluate(() => { const n = document.querySelector("#figures-old"), b = n && n.querySelector("button").getBoundingClientRect(), r = n && n.getBoundingClientRect(); return n && { in: r.left >= 0 && r.right <= innerWidth, h: b.height, wide: document.documentElement.scrollWidth <= innerWidth + 1, under: r.top >= document.querySelector("#scoreboard").getBoundingClientRect().bottom - 1 }; });
      check(`the figures are old, ${w}: the line fits, 44 px, under the figures`, !!box && box.in && box.h >= 43.5 && box.wide && box.under, JSON.stringify(box));
      await ctx.close();
    }
  });

  await run("ends 5: Try again on the list shows that it asks", async () => {
    const { ctx, page, st, errors } = await open(browser), look = () => page.evaluate(() => ({ err: !!document.querySelector("#list-host .err-box"), pale: !!document.querySelector("#list-host .loading-list, #list-host .loading") }));
    st.on = (b) => (b.action === "clients" ? "lost" : null); await page.evaluate(() => setFilter({ q: "zz" })); await page.waitForSelector("#list-host .err-box");
    st.on = (b) => (b.action === "clients" ? "slow" : null); await page.click("#list-host .err-box button"); await page.waitForTimeout(200);
    const now = await look();
    check("Try again: while it asks the frame is gone and the list is pale", !now.err && now.pale, JSON.stringify(now));
    await until(page, () => !S.loading); check("Try again: then the list", !(await look()).err && (await page.$$("#list-host tbody tr")).length > 0);
    st.on = (b) => (b.action === "clients" ? "lost" : null); await page.evaluate(() => setFilter({ q: "zz-" })); await until(page, () => !!document.querySelector("#list-host .err-box"));
    await page.click("#list-host .err-box button"); await until(page, () => !S.loading);
    check("Try again, lost twice: the frame is back", (await look()).err && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ days are the boutique's days
  await run("ends 8: a moment is written with its day and time in Tashkent, whatever the device says", async () => {
    for (const tz of ["America/New_York", "Asia/Tokyo"]) {
      const { ctx, page, errors } = await open(browser, { tz, now: "2026-11-17T20:30:00Z" }), N = `days, a device in ${tz}: `;
      const d = await page.evaluate(() => { const out = {}; for (const l of ["en", "ru"]) { setLang(l); S.exp = { kind: "list" }; const m = "2026-11-17T20:30:00.123+00:00";
        out[l] = [fmtDate(m), fmtDateTime(m), fmtDate("2026-11-17"), fmtDate("2026-11-17T00:00:00+00:00"), fmtNear("2026-11-17"), fmtDate(null), fmtDate("not a day"), nextBirthday("1990-11-18"), nextBirthday("1990-11-17"), exportFilename({ exported_at: m }).slice(-15), aboutSheet({ exported_at: m, total: 1 }, "x").rows[5][1]].join(" | "); S.exp = null; } return out; });
      check(N + "in English", d.en === "18 Nov 2026 | 18 Nov 2026, 01:30 | 17 Nov 2026 | 17 Nov 2026 | Tue 17 Nov | — | not a day | 0 | 364 | 2026-11-18.xlsx | 18.11.2026, 01:30", d.en);
      check(N + "in Russian", d.ru === "18 ноя 2026 | 18 ноя 2026, 01:30 | 17 ноя 2026 | 17 ноя 2026 | вт, 17 ноя | — | not a day | 0 | 364 | 2026-11-18.xlsx | 18.11.2026, 01:30", d.ru);
      await go(page, A);
      const on = await page.evaluate(() => { S.card.events.unshift({ id: 1, client_id: S.cardId, at: "2026-11-17T20:30:00Z", actor: "Tester", action: "note", note: "Zz at night" }); S.cardTab = "overview"; S.ctAll = true; renderDrawer();
        const n = [...document.querySelectorAll("#drawer .timeline li")].find((x) => x.textContent.includes("Zz at night")); return n && n.querySelector(".on").textContent; });
      check(N + "a note written at night has the new day on the Overview", on === "18 ноя 2026", String(on));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // ------------------------------------------------------------ nothing found, the Cockpit's marks, long dashes
  await run("ends 9: a list with nothing in it offers one way out and counts nothing", async () => {
    const { ctx, page, errors } = await open(browser);
    for (const [lang, word] of [["en", "Clear filters"], ["ru", "Сбросить фильтры"]]) {
      await page.evaluate((l) => { setLang(l); }, lang);
      const look = () => page.evaluate((w) => ({ ways: [...document.querySelectorAll("main button")].filter((n) => n.getClientRects().length && n.textContent.trim() === w).map((n) => (n.closest("#fpills") ? "pills" : "list")).join(), clear: document.querySelectorAll("#fpills .fpill").length,
        count: [...document.querySelectorAll("#list-count span:not(.sr-only)")].map((n) => n.innerText).join(" "), read: document.querySelector("#list-count").textContent.trim() }), word);
      await page.evaluate(() => setFilter({ abc_class: "A", lifecycle_status: "Active" })); await until(page, () => !S.loading); const some = await look();
      check(`nothing found, ${lang}: with clients in the list the way out is beside the filters, and they are counted`, some.ways === "pills" && some.clear === 2 && /\d+–\d+/.test(some.count), JSON.stringify(some));
      await page.evaluate(() => setFilter({ q: "nobody at all" })); await until(page, () => !S.loading && !S.rows.length); const none = await look();
      check(`nothing found, ${lang}: one button, in the list, and no count of nought`, none.ways === "list" && none.clear >= 2 && none.count === "" && none.read === (lang === "ru" ? "Нет записей по этим фильтрам." : "No records match these filters."), JSON.stringify(none));
      await page.click("#list-host .empty button"); await until(page, () => !S.loading && !!S.rows.length); const all = await look();
      check(`nothing found, ${lang}: it brings the whole list back`, all.clear === 0 && all.ways === "" && /4[89]$/.test(all.count), JSON.stringify(all));
    }
    check("nothing found: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("ends 10: the clients by value of the Cockpit, one is not to be contacted", async () => {
    const REP = "Zz Rep A.", r = Array.from({ length: 30 }, (x, i) => mock.record("DLD-" + String(i + 1).padStart(4, "0"))).find((x) => x && x.client_owner === REP && x.record_type === "client" && !x.do_not_contact), was = r.do_not_contact;
    try {
      r.do_not_contact = true;
      const { ctx, page, errors } = await open(browser, { view: "cockpit" });
      await page.evaluate((rep) => loadCockpit(rep), REP); await until(page, () => S.ck && !S.ck.loading && !!document.querySelector("#ck-clients")); await page.waitForTimeout(100);
      for (const [lang, words] of [["en", "do not contact"], ["ru", "не беспокоить"]]) {
        await page.evaluate((l) => { setLang(l); }, lang); await until(page, () => !!document.querySelector("#ck-clients"));
        const got = await page.evaluate((w) => [...document.querySelectorAll("#ck-clients tbody tr")].map((n) => ({ id: n.dataset.id, says: n.innerText.toLowerCase().includes(w) })), words);
        const marks = await page.evaluate(() => S.ck.mine.rows.map((x) => ({ id: x.client_id, says: !!x.do_not_contact })));
        check(`clients by value, ${lang}: the marked ones and no other say so`, got.length > 0 && JSON.stringify(got) === JSON.stringify(marks) && got.some((x) => x.id === r.client_id && x.says), JSON.stringify([got, marks]).slice(0, 400));
      }
      check("clients by value: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    } finally { r.do_not_contact = was; }
  });
  await run("ends 11: the page's own sentences have no long dash between them", async () => {
    const { ctx, page } = await open(browser);
    // each sentence the page can say, English: none; Russian only where a word is missing ("не длиннее…", «Пол — М или Ж»), named here
    const bad = await page.evaluate(() => Object.keys(RU).filter((k) => / — /.test(k)));
    check("no English sentence with a long dash, but the workbook's own line", bad.join() === "Delardi client data — internal. Do not forward outside the company.", bad.join(" | "));
    const net = await page.evaluate(() => { netDown(); const en = document.querySelector("#net").textContent; setLang("ru"); return [en, document.querySelector("#net").textContent]; });
    check("the line that is lost is said in two sentences", net.join(" | ") === "No connection. What you see may be out of date. | Нет связи. Данные могут быть устаревшими.", net.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ a client who was merged while a note is written
  const SAYS = { en: "This record was merged into DLD-0001. Write the note there.", ru: "Эта запись объединена с DLD-0001. Заметку напишите там." };
  const merged = async (fn) => { const r = mock.record(A), was = { state: r.record_state, into: r.merged_into };
    try { await fn(() => Object.assign(r, { record_state: "merged", merged_into: "DLD-0001", state_by: "Tester", state_at: "2026-12-20T10:00:00Z" })); }
    finally { r.record_state = was.state; if (was.into === undefined) delete r.merged_into; else r.merged_into = was.into; } };
  const form = (p) => p.evaluate(() => { const n = document.querySelector("#note-text"), f = n && n.closest("form"), a = f && f.querySelector(".form-under a"), r = f && f.getBoundingClientRect();
    return f && { typed: n.value, says: ((f.querySelector(".form-under") || {}).innerText || "").replace(/\s+/g, " ").trim(), to: a && a.getAttribute("href"), high: a ? Math.round(a.getBoundingClientRect().height) : 0, save: f.querySelector("[type=submit]").disabled,
      cancel: f.querySelector(".form-actions .btn.subtle").disabled, err: ((f.querySelector(".form-err") || {}).innerText || ""), focus: document.activeElement === n, in: r.left >= 0 && r.right <= innerWidth + 1, wide: document.documentElement.scrollWidth <= innerWidth + 1 }; });
  await run("ends 6: a client merged elsewhere, the note form is open", async () => {
    for (const [w, tab, lang] of [[1280, "overview", "en"], [1280, "history", "ru"], [768, "overview", "ru"], [390, "overview", "en"], [390, "history", "ru"]]) await merged(async (merge) => {
      const { ctx, page, errors } = await open(browser, w < 1000 ? { touch: true } : {}, { width: w, height: 844 }), N = `merged elsewhere, ${w} ${tab} ${lang}: `;
      await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang); await go(page, A);
      await page.click(`#drawer .card-tab[data-tab=${tab}]`); await page.click("#drawer .add-note"); await page.waitForSelector("#note-text"); await page.waitForTimeout(150); await page.fill("#note-text", "Zz typed words");
      merge(); await page.evaluate(() => quietRefresh()); await page.waitForTimeout(150);
      const d = await form(page);
      check(N + "the form says so, with the way there, and keeps what was typed", !!d && d.typed === "Zz typed words" && d.says === SAYS[lang] + (lang === "ru" ? " Открыть DLD-0001" : " Open DLD-0001") && d.to === "#DLD-0001" && d.focus, JSON.stringify(d));
      check(N + "Save is off, Cancel is not, it fits", !!d && d.save && !d.cancel && d.in && d.wide && d.high >= 43, JSON.stringify(d));
      if (!d || !d.to) { await ctx.close(); return; }
      await page.click("#drawer .form-under a"); await page.waitForSelector(".kit-confirm"); await page.click(".kit-confirm [data-kit-cancel]"); await page.waitForTimeout(200);
      check(N + "the way there asks first, Stay keeps the words", (await page.evaluate(() => S.cardId)) === A && ((await form(page)) || {}).typed === "Zz typed words");
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  });
  await run("ends 7: a client merged elsewhere, the service refuses the note", async () => {
    for (const lang of ["en", "ru"]) await merged(async (merge) => {
      const { ctx, page, st, errors } = await open(browser), N = `the note is refused, ${lang}: `;
      await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang); await go(page, A); await page.click("#drawer .add-note"); await page.waitForTimeout(150); await page.fill("#note-text", "Zz typed words");
      merge(); st.refuse = { add_note: [409, { error: SAYS.en }] };
      await page.click("#drawer form.editor [type=submit]"); await until(page, () => !S.busy && !!document.querySelector(".form-under, .form-err")); await page.waitForTimeout(200);
      const d = await form(page);
      check(N + "said once, in the language, the words stay, Save is off", !!d && d.typed === "Zz typed words" && d.says.startsWith(SAYS[lang]) && d.err === "" && d.save && st.n.add_note === 1, JSON.stringify(d));
      check(N + "the page behind is the merged one", (await text(page, "#drawer .drawer-head")).includes(lang === "ru" ? "Объединено с DLD-0001" : "Merged into DLD-0001"), await text(page, "#drawer .drawer-head"));
      st.on = (b) => (b.action === "client" ? "lost" : null);
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
    // the page cannot read the client again: the refusal itself stands in the form
    const { ctx, page, st } = await open(browser);
    await page.evaluate(() => setLang("ru")); await go(page, A); await page.click("#drawer .add-note"); await page.waitForTimeout(150); await page.fill("#note-text", "Zz typed words");
    st.refuse = { add_note: [409, { error: SAYS.en }] }; st.on = (b) => (b.action === "client" ? "lost" : null);
    await page.click("#drawer form.editor [type=submit]"); await until(page, () => !S.busy && !!document.querySelector(".form-err")); await page.waitForTimeout(150);
    const d = await form(page);
    check("the note is refused and the client cannot be read: the refusal in Russian, the words stay", !!d && d.err === SAYS.ru && d.typed === "Zz typed words" && !d.save, JSON.stringify(d));
    await ctx.close();
  });

  // the service names the record that is kept at the end of a chain, the record itself only the next one
  await run("ends 12: merged into a record that was merged as well", async () => {
    const END = { en: SAYS.en.replace("0001", "0005"), ru: SAYS.ru.replace("0001", "0005") };
    for (const lang of ["en", "ru"]) for (const late of [false, true]) await merged(async (merge) => {
      const { ctx, page, st, errors, limit } = await open(browser), N = `a chain of merges, ${late ? "refused after the limit" : "refused"}, ${lang}: `;
      await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang); await go(page, A); await page.click("#drawer .add-note"); await page.waitForTimeout(150); await page.fill("#note-text", "Zz typed words");
      merge(); st.refuse = { add_note: [409, { error: END.en }] };
      if (late) { await limit(400); st.on = (b) => (b.action === "add_note" ? "slow" : null); }
      await page.click("#drawer form.editor [type=submit]"); await until(page, () => !S.busy && !!document.querySelector(".form-under a")); await page.waitForTimeout(200);
      const right = (d) => !!d && d.typed === "Zz typed words" && d.says.startsWith(END[lang]) && d.to === "#DLD-0005" && d.err === "" && d.save;
      let d = await form(page); check(N + "the form names the record that the service named, and leads there", right(d), JSON.stringify(d));
      await page.evaluate(() => quietRefresh()); await page.waitForTimeout(200);
      d = await form(page); check(N + "read again it still does", right(d), JSON.stringify(d));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  });

  // ------------------------------------------------------------ an open client who could not be read again
  await run("ends 13: an open client is read again without an answer", async () => {
    const OLD = { en: ["This page could not be read again. It may be out of date.", "Try again", "Loading…"], ru: ["Страницу не удалось обновить. Данные могут быть устаревшими.", "Повторить", "Загружаем…"] };
    const line = (p) => p.evaluate(() => { const n = document.querySelector("#drawer .card-old"); if (!n || !n.getClientRects().length) return null; const b = n.querySelector("button").getBoundingClientRect(), r = n.getBoundingClientRect();
      return { says: n.querySelector("[role=status]").textContent, button: n.querySelector("button").textContent, high: b.height, small: parseFloat(getComputedStyle(n).fontSize), under: r.top >= document.querySelector("#drawer .card-tabs").getBoundingClientRect().bottom - 1,
        in: r.left >= 0 && r.right <= innerWidth && b.right <= innerWidth, wide: document.documentElement.scrollWidth <= innerWidth + 1, n: document.querySelectorAll("#drawer .card-old").length }; });
    for (const [w, lang, how] of [[1280, "en", "cut"], [768, "ru", "failed"], [360, "ru", "cut"], [360, "en", "failed"]]) {
      const { ctx, page, st, errors, limit } = await open(browser, w < 1000 ? { touch: true } : {}, { width: w, height: 800 }), N = `an open client, the reading is ${how}, ${w} ${lang}: `;
      await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang); await go(page, A); await limit(300);
      check(N + "nothing is said before", (await line(page)) === null);
      const off = () => { if (how === "cut") st.on = (b) => (b.action === "client" ? "never" : null); else st.refuse = { client: [500, { error: "Something went wrong" }] }; }, on = () => { st.on = null; st.refuse = null; };
      off(); await page.evaluate(() => quietRefresh()); await page.waitForTimeout(100);
      let d = await line(page);
      check(N + "one line says that the page may be behind, with Try again", !!d && d.says === OLD[lang][0] && d.button === OLD[lang][1] && d.n === 1, JSON.stringify(d));
      check(N + "it is under the tabs, 44 px, and fits", !!d && d.high >= 43.5 && d.small >= 11 && d.under && d.in && d.wide, JSON.stringify(d));
      check(N + "nothing else is said and the client is there", (await page.evaluate(() => !S.cardError && !!document.querySelector("#drawer-title").textContent && !document.querySelector("#toast-stay"))));
      const seen = []; for (const t of ["purchases", "cleanup", "history", "overview"]) { await page.click(`#drawer .card-tab[data-tab=${t}]`); seen.push(!!(await line(page))); }
      check(N + "on every tab", seen.every(Boolean), seen.join());
      on(); st.on = (b) => (b.action === "client" ? "slow" : null); await limit(3000); await page.click("#drawer .card-old button"); await page.waitForTimeout(100);
      d = await line(page); check(N + "Try again says that it asks", !!d && d.button === OLD[lang][2], JSON.stringify(d));
      check(N + "answered, the line goes", await until(page, () => !document.querySelector("#drawer .card-old")));
      // typing in a form beside it stays, and the line goes with the next save too
      on(); await limit(300); await page.click("#drawer .add-note"); await page.waitForTimeout(150); await page.fill("#note-text", "Zz typed words"); off(); await page.evaluate(() => quietRefresh()); await page.waitForTimeout(100);
      check(N + "a form that is open keeps its words and the cursor", !!(await line(page)) && ((await form(page)) || {}).typed === "Zz typed words" && ((await form(page)) || {}).focus);
      on(); await limit(0); await page.click("#drawer form.editor [type=submit]"); await until(page, () => !S.busy && !S.edit);
      check(N + "a save brings the client new: the line goes", (await line(page)) === null);
      off(); await limit(300); await page.evaluate(() => quietRefresh()); await page.waitForTimeout(100); const was = !!(await line(page)); on(); await limit(0); await go(page, "DLD-0002");
      check(N + "another client starts without it; no script errors", was && (await line(page)) === null && errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // no line: the band says it already, and once it is gone the page says it itself
    const { ctx, page, st } = await open(browser); await go(page, A);
    st.on = (b) => (b.action === "client" ? "lost" : null); await page.evaluate(async () => { await refreshCard(); });
    const band = await page.evaluate(() => !document.querySelector("#net").hidden), beside = await line(page);
    await page.evaluate(() => netUp(true)); await page.waitForTimeout(300); await page.evaluate(() => call("stats")); await page.waitForTimeout(100);
    const gone = await page.evaluate(() => document.querySelector("#net").hidden), then = await line(page);
    check("an open client, no connection: the band alone says it, then the page's line", band && beside === null && gone && !!then && then.says === OLD.en[0], JSON.stringify([band, beside, gone, then]));
    await ctx.close();
  });
};
