// The CRM's checks, a save that the service stores after the page has stopped waiting (25 Dec 2026, slice 6.7, second round). At
// 20 seconds the form is free, with the words of every request without an answer; the write itself is not cut: it stays under way
// for two minutes. The next Save on that client waits for it, so it can neither overwrite newer words nor stand there twice, and
// its answer, when it comes after all, puts the "may or may not be saved" away and shows what is on record.
// The limits are shortened here: 0.4 s for the form, 0.3 s for the wait of the next Save, 2.4 s for giving up.
// Run by qa/test.js: node qa/test.js late
"use strict";
const { mock, check, setup, settled, cardTab, norm, yes } = require("./lib");

const A = "DLD-0003", P1 = "DLD-0001", RICH = mock.RICH_ID, H = { "Access-Control-Allow-Origin": "*" };
const SAVE = "#drawer form.editor button[type=submit]", CANCEL = "#drawer form.editor .btn.subtle";
const SLOW = { en: "The server did not answer. Try again.", ru: "Сервер не ответил. Попробуйте ещё раз." };
const NOT_YET = { en: "Not saved yet: the earlier save has not answered. Your text is still here, save again in a moment.", ru: "Ещё не сохранено: предыдущее сохранение пока без ответа. Текст на месте, сохраните ещё раз чуть позже." };
const EARLIER = { en: "Earlier changes saved. Save again for the latest edits.", ru: "Предыдущие изменения сохранены. Сохраните новые правки ещё раз." };
const token = () => mock.signIn("demo").token;
const card = (id) => mock.handle({ action: "client", id, token: token() })[1];
const notes = (id, t) => card(id).events.filter((e) => e.action === "note" && e.note === t).length;
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

// st.on(body, n) (n: how often this action was asked): nothing: answered at once; { late: promise }: it reaches the service only then, and is
// answered; { late, answer: [status, data] }: refused then; "never": stored at once and never answered; "lost": stored, the answer is lost.
async function open(browser, opts = {}, vp) {
  const s = await setup(browser, vp || { width: 1280, height: 900 }, opts), st = { on: null, n: {}, sent: [] };
  s.page.setDefaultTimeout(6000);
  await s.page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (r) => {
    const b = r.request().method() === "OPTIONS" ? {} : JSON.parse(r.request().postData() || "{}");
    if (!b.action) return r.fallback();
    const n = st.n[b.action] = (st.n[b.action] || 0) + 1, how = (st.on && st.on(b, n)) || {};
    st.sent.push(b);
    if (how.late) await how.late;
    const [status, data] = how.answer || mock.handle(b);
    if (how === "never") return null;
    if (how === "lost") return r.abort();
    return r.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(data) }).catch(() => {});
  });
  await settled(s.page);
  await s.page.evaluate(() => { S.ctAll = true; window.__API_TIMEOUT_MS = 400; });
  if (opts.lang) await s.page.evaluate((l) => { if (LANG !== l) setLang(l); }, opts.lang);
  return { ...s, st };
}
// The first of these writes reaches the service only when the gate opens.
const first = (st, action, answer) => { const g = gate(), was = st.n[action] || 0; st.on = (b, n) => (b.action === action && n === was + 1 ? { late: g.p, answer } : null); return g; };
const go = async (p, id) => { await p.evaluate((i) => { openCard(i); }, id); await p.waitForFunction((i) => S.card && S.card.client.client_id === i, id); await p.waitForTimeout(80); };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 4000 }).then(() => true, () => false);
const text = (p, sel) => p.evaluate((q) => { const n = document.querySelector(q); return n ? n.innerText.replace(/\s+/g, " ").trim() : ""; }, sel);
const free = (p) => until(p, () => !S.busy && !!document.querySelector("#drawer .form-err"));      // cut: the form is free again, with why
const idle = (p) => until(p, () => !S.busy && !S.popping);
const calm = (p) => p.waitForTimeout(200);
const said = (p) => p.evaluate(() => { const t = document.querySelector("#toast"); return t.classList.contains("show") ? t.textContent : ""; });
const tray = (p) => text(p, "#toast-stay");
const count = (st, action) => st.sent.filter((b) => b.action === action).length;
const at = (p) => p.evaluate(() => ({ id: S.cardId, edit: S.edit && S.edit.kind, busy: S.busy, ov: S.ov.join(), hash: location.hash, err: (document.querySelector("#drawer .form-err") || {}).textContent || "" }));
const shut = async (p) => { await p.evaluate(() => closeCard()); await p.waitForFunction(() => !S.cardId && !S.popping); };      // at once
const leave = async (p) => { await p.click("#card-back"); if (await p.waitForSelector(".kit-confirm", { timeout: 400 }).catch(() => null)) await yes(p); await p.waitForFunction(() => !S.cardId && !S.popping); };
const today = (p) => p.evaluate(() => todayIso());

// The forms that write over what is there: how each is opened and filled, and what is on record.
const WHOLE = {
  "preferences": { id: P1, action: "personal_set", open: (p) => p.click('#drawer [data-act="edit-prefs"]'), box: "#pp-fav", now: () => card(P1).personal.fav_brands },
  "about": { id: P1, action: "personal_set", open: (p) => p.click('#drawer [data-act="edit-about"]'), box: "#pt-text", now: () => card(P1).personal.about },
  "the contact note": { id: A, action: "set_contact", open: async (p) => { if (!(await p.$("#ov-more"))) await p.click("#drawer .ov-more-btn"); await p.click("#drawer .contact-sec .aside-btn"); }, box: "#contact-note", now: () => card(A).client.contact_note },
  "the name": { id: A, action: "resolve_field", open: async (p) => { await cardTab(p, "cleanup"); await p.click('#drawer button[data-field="name"]'); }, box: "#fe-other", more: (p) => p.check('input[name="fe-basis"][value="client"]'), now: () => card(A).client.name_confirmed },
};
// The forms that add an entry, and how often it is on record.
const ADDS = {
  "a note": { id: A, action: "add_note", box: "#note-text", open: (p) => p.click("#drawer .add-note"), done: { en: "Saved.", ru: "Сохранено." }, n: (t) => notes(A, t) },
  "a contact": { id: A, action: "contact_add", box: "#ct-note", open: async (p) => { await p.click("#drawer .log-contact"); await p.check('input[name=ct-ch][value="call"]'); }, done: { en: "Contact logged.", ru: "Контакт отмечен." }, n: (t) => mock.CONTACTS.filter((x) => x.client_id === A && x.note === t).length },
  "a date": { id: A, action: "date_add", box: "#pd-label", open: async (p) => { await p.click('#drawer [data-act="edit-dates"]'); await p.check('input[name=pd-kind][value="partner_birthday"]'); await p.fill("#pd-date", "14.03"); }, done: { en: "Date added.", ru: "Дата добавлена." }, n: (t) => mock.DATES.filter((x) => x.client_id === A && x.label === t).length },
};

module.exports = async (go1, browser) => {
  const run = (name, fn) => go1(name, async () => { mock.reset(); await fn(); });      // each from the stand-in's own data (a client holds twelve dates)
  for (const [name, F] of Object.entries(WHOLE)) await run("late 1: " + name + ", written over", async () => {
    const lang = name === "about" ? "ru" : "en", { ctx, page, st, errors } = await open(browser, { lang }), N = `a late save, ${name}: `;
    await go(page, F.id); const v1 = "Zz First Words", v2 = "Zz Second Words";
    // pressed while the first is still under way: it waits for it
    let g = first(st, F.action); await F.open(page); await calm(page); await page.fill(F.box, v1); if (F.more) await F.more(page); await page.click(SAVE);
    check(N + "after the limit the form is free, with its text and the words of every request without an answer", await free(page) && (await at(page)).err === SLOW[lang] && (await page.inputValue(F.box)) === v1, JSON.stringify(await at(page)));
    await page.fill(F.box, v2); await page.click(SAVE); await page.waitForTimeout(100);
    check(N + "the next Save waits: nothing is sent past the first", count(st, F.action) === 1 && (await at(page)).busy, String(count(st, F.action)));
    g.open(); await idle(page); await calm(page);
    check(N + "the first lands, then the second is written: the newer words stand", F.now() === v2 && count(st, F.action) === 2 && !(await at(page)).edit, JSON.stringify([F.now(), await at(page)]));
    // it does not come in time: said, and nothing is sent; then its answer comes under the changed form
    g = first(st, F.action); await F.open(page); await calm(page); await page.fill(F.box, v1 + " 3"); if (F.more) await F.more(page); await page.click(SAVE); await free(page);
    await page.fill(F.box, v2 + " 4"); await page.click(SAVE); await page.waitForTimeout(80); await free(page);
    check(N + "still no answer: said plainly, the text stays, nothing is sent", (await at(page)).err === NOT_YET[lang] && (await page.inputValue(F.box)) === v2 + " 4" && count(st, F.action) === 3, JSON.stringify(await at(page)));
    g.open(); await until(page, () => !document.querySelector("#drawer .form-err")); await calm(page);
    check(N + "its answer comes: the words about it go, the newer text stays, and it is said", (await at(page)).err === "" && (await page.inputValue(F.box)) === v2 + " 4" && (await said(page)) === EARLIER[lang] && F.now() === v1 + " 3", JSON.stringify([await at(page), await said(page), F.now()]));
    check(N + "nobody is told that somebody else changed it", (await text(page, "#drawer .form-under")) === "", await text(page, "#drawer .form-under"));
    if (F.more) await F.more(page);
    await page.click(SAVE); await idle(page); await calm(page);
    check(N + "Save then writes the newer words", F.now() === v2 + " 4" && !(await at(page)).edit, JSON.stringify([F.now(), await at(page)]));
    // it was stored at once and only its answer hangs: the next Save sees that and does not wait for it
    let k = 0; const was = count(st, F.action); st.on = (b) => (b.action === F.action && !k++ ? "never" : null);
    await F.open(page); await calm(page); await page.fill(F.box, v1 + " 5"); if (F.more) await F.more(page); await page.click(SAVE); await free(page);
    await page.fill(F.box, v2 + " 6"); await page.click(SAVE); const quick = await page.waitForFunction(() => !S.busy, null, { timeout: 250 }).then(() => true, () => false); await idle(page); await calm(page);
    check(N + "stored already, only the answer is missing: the next Save looks first and does not wait", quick && F.now() === v2 + " 6" && count(st, F.action) === was + 2, JSON.stringify([quick, F.now(), count(st, F.action) - was]));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  for (const [name, F] of Object.entries(ADDS)) for (const lang of ["en", "ru"]) await run("late 2: " + name + ", twice " + lang, async () => {
    const { ctx, page, st, errors } = await open(browser, { lang }), N = `a late save, ${name}, ${lang}: `, T = (i) => "Zz late " + lang + " " + i;
    const fill = async (t) => { await F.open(page); await calm(page); await page.fill(F.box, t); await page.click(SAVE); };
    await go(page, F.id);
    let g = first(st, F.action); await fill(T(1)); await free(page);
    check(N + "after the limit the form is free with its text and why", (await at(page)).err === SLOW[lang] && (await page.inputValue(F.box)) === T(1), JSON.stringify(await at(page)));
    await page.click(SAVE); await page.waitForTimeout(100); const waits = (await at(page)).busy && count(st, F.action) === 1;
    g.open(); await idle(page); await calm(page);
    check(N + "saved again while it is under way: it waits, and it is there once", waits && F.n(T(1)) === 1 && count(st, F.action) === 1 && !(await at(page)).edit, JSON.stringify([waits, F.n(T(1)), await at(page)]));
    // no answer in time either
    g = first(st, F.action); await fill(T(2)); await free(page); await page.click(SAVE); await page.waitForTimeout(80); await free(page);
    check(N + "still no answer: said plainly, nothing is sent", (await at(page)).err === NOT_YET[lang] && count(st, F.action) === 2 && (await page.inputValue(F.box)) === T(2), JSON.stringify(await at(page)));
    // its answer comes while the form stands there as it was sent
    g.open(); const closed = await until(page, () => !S.edit && !S.popping); await calm(page);
    check(N + "its answer comes: the form closes as saved, once on the record, on the page", closed && F.n(T(2)) === 1 && (await said(page)) === F.done[lang] && (await text(page, "#drawer")).includes(T(2)) && (await at(page)).ov === "card" && !(await tray(page)), JSON.stringify([F.n(T(2)), await said(page), await at(page)]));
    // typed on meanwhile
    g = first(st, F.action); await fill(T(3)); await free(page); await page.fill(F.box, T(3) + " and more"); g.open(); await until(page, () => !document.querySelector("#drawer .form-err")); await calm(page);
    check(N + "typed on meanwhile: the form and the cursor stay, the words about it go, it is said", (await at(page)).err === "" && (await page.inputValue(F.box)) === T(3) + " and more" && "#" + await page.evaluate(() => document.activeElement.id) === F.box && (await said(page)) === EARLIER[lang], JSON.stringify([await at(page), await said(page)]));
    await page.click(SAVE); await idle(page); await calm(page);
    check(N + "then both are there, and that is said", F.n(T(3)) === 1 && F.n(T(3) + " and more") === 1 && (await tray(page)).startsWith(lang === "ru" ? "Ваш прежний вариант тоже сохранён." : "Your earlier version was saved too."), JSON.stringify([F.n(T(3)), F.n(T(3) + " and more"), await tray(page)]));
    await page.evaluate(() => { const b = document.querySelector("#toast-stay button"); if (b) b.click(); });
    // refused after all
    g = first(st, F.action, [409, { error: "Zz refused." }]); await fill(T(4)); await free(page); g.open(); await until(page, () => /Zz refused/.test(document.querySelector("#drawer").innerText)); await calm(page);
    check(N + "refused after all: the form says why, the text stays", (await at(page)).err === "Zz refused." && (await page.inputValue(F.box)) === T(4), JSON.stringify(await at(page)));
    await page.click(SAVE); await idle(page); await calm(page); check(N + "and the next Save writes it", F.n(T(4)) === 1 && !(await at(page)).edit, String(F.n(T(4))));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("late 3: never answered", async () => {
    for (const [name, F] of [["a note", ADDS["a note"]], ["preferences", WHOLE.preferences]]) {
      const { ctx, page, st, errors } = await open(browser), N = `never answered, ${name}: `, g = first(st, F.action);
      await go(page, F.id); await F.open(page); await calm(page); await page.fill(F.box, "Zz never 1"); await page.click(SAVE); await free(page);
      await page.fill(F.box, "Zz never 2"); await page.click(SAVE); await page.waitForTimeout(80); await free(page);
      check(N + "at first the client is held", (await at(page)).err === NOT_YET.en && count(st, F.action) === 1, JSON.stringify(await at(page)));
      await page.waitForTimeout(1900); check(N + "given up: the form still says so and has its text", (await page.inputValue(F.box)) === "Zz never 2" && (await at(page)).edit !== null);
      await page.click(SAVE); await idle(page); await calm(page);
      check(N + "given up: the next Save goes through", count(st, F.action) === 2 && !(await at(page)).edit && (F.n ? F.n("Zz never 2") === 1 : F.now() === "Zz never 2"), JSON.stringify([count(st, F.action), await at(page)]));
      check(N + "no band, no script errors", errors.length === 0 && await page.evaluate(() => document.querySelector("#net").hidden), errors.join(" | "));
      g.open(); await ctx.close();
    }
    const { ctx, page, st } = await open(browser), g = first(st, "add_note"); await page.evaluate(() => { window.__API_TIMEOUT_MS = 0; });
    await go(page, A); await page.clock.install(); await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz clock"); await page.click(SAVE); await page.waitForTimeout(60);
    await page.clock.runFor(19000); const at19 = await page.evaluate(() => S.busy); await page.clock.runFor(1500); const at20 = await page.evaluate(() => !S.busy && underWay.size === 1);
    await page.clock.runFor(98000); const at118 = await page.evaluate(() => underWay.size); await page.clock.runFor(3000); await page.waitForTimeout(60); const at121 = await page.evaluate(() => underWay.size);
    check("the limits: the form waits 20 seconds, the write two minutes", at19 && at20 && at118 === 1 && at121 === 0, JSON.stringify([at19, at20, at118, at121]));
    g.open(); await ctx.close();
  });

  await run("late 4: the client's page was left", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, st, errors } = await open(browser, { lang }), N = `a late save, the page was left, ${lang}: `, OK = (lang === "ru" ? "Сохранено: " : "Saved: ") + A + ".";
      const write = async (t) => { await page.click("#drawer .add-note"); await page.fill("#note-text", t); await page.click(SAVE); };
      // left before the limit: the line that says "may or may not", which goes when the answer comes
      await go(page, A); let g = first(st, "add_note"); await write("Zz left 1" + lang); await shut(page);
      const may = await until(page, () => /may or may not be saved|возможно, сохранено/.test((document.querySelector("#toast-stay") || {}).innerText || ""));
      g.open(); const off = await until(page, () => !document.querySelector("#toast-stay")); await calm(page);
      check(N + "said that it may or may not be saved; its answer takes that away and says that it is", may && off && (await said(page)) === OK && notes(A, "Zz left 1" + lang) === 1, JSON.stringify([may, off, await said(page)]));
      // refused after all: the line says that
      await go(page, A); g = first(st, "add_note", [409, { error: "Zz refused." }]); await write("Zz left 2" + lang); await shut(page); await until(page, () => !!document.querySelector("#toast-stay")); g.open(); await calm(page);
      check(N + "refused after all: that stands there instead", (await tray(page)).replace(/ ×$/, "") === (lang === "ru" ? "Не сохранено для " : "Not saved for ") + A + ": Zz refused.", await tray(page));
      await page.click("#toast-stay button");
      // left, opened again, the same words typed once more
      await go(page, A); g = first(st, "add_note"); await write("Zz left 3" + lang); await free(page); await leave(page); await go(page, A); await write("Zz left 3" + lang); await page.waitForTimeout(80); const waits = (await at(page)).busy;
      g.open(); await idle(page); await calm(page);
      check(N + "the client opened again, the same words saved again: it waits, and the note is there once", waits && notes(A, "Zz left 3" + lang) === 1 && !(await at(page)).edit, JSON.stringify([waits, notes(A, "Zz left 3" + lang), await at(page)]));
      // left, another client open with a form: nothing of it moves
      g = first(st, "add_note"); await write("Zz left 4" + lang); await free(page); await leave(page); await go(page, P1); await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz on another"); const b = await at(page);
      g.open(); await calm(page); await calm(page);
      check(N + "another client's page with a form does not move, and it is said by its number", JSON.stringify(await at(page)) === JSON.stringify(b) && (await page.inputValue("#note-text")) === "Zz on another" && (await said(page)) === OK && notes(A, "Zz left 4" + lang) === 1, JSON.stringify([b, await at(page), await said(page)]));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("late 5: locked meanwhile", async () => {
    for (const how of ["stored", "refused", "the session of before is over"]) {
      const { ctx, page, st, errors } = await open(browser), N = `a late save, locked meanwhile, ${how}: `;
      await go(page, A); const g = first(st, "add_note", { refused: [409, { error: "Zz refused." }], "the session of before is over": [401, { error: "That session is not valid. Enter your passcode again." }] }[how]);
      await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz locked " + how); await page.click(SAVE); await free(page);
      await page.evaluate(() => { window.__s = JSON.stringify(S.session); lockNow(); }); await calm(page);
      if (how[0] === "t") { await page.evaluate(() => { S.session = { ...JSON.parse(window.__s) }; start(); }); await until(page, () => !S.locked); }
      const before = await page.evaluate(() => document.body.innerText.length); g.open(); await calm(page); await calm(page);
      const now = await page.evaluate(() => ({ locked: S.locked, card: S.card, id: S.cardId, stay: !!document.querySelector("#toast-stay"), says: document.body.innerText, busy: S.busy }));
      check(N + (how[0] === "t" ? "the person who signed in since stays signed in" : "nothing of the client comes back"), now.locked === (how[0] !== "t") && !now.card && !now.id && !now.stay && !/Zz refused|Saved/.test(now.says) && errors.length === 0, JSON.stringify([now.locked, now.id, now.stay, before, errors]));
      await ctx.close();
    }
  });

  await run("late 6: a button without a form", async () => {
    const { ctx, page, st, errors } = await open(browser), N = "a late save, a missed request: ", status = () => card(RICH).telegram.missed[0].status;
    await go(page, RICH); await cardTab(page, "purchases");
    const g = first(st, "missed_status"), press = async (s) => { await page.click(`#drawer [data-missed="901"] [data-status="${s}"]`); };
    const [one, two] = await page.$$eval('#drawer [data-missed="901"] [data-status]', (n) => n.map((x) => x.dataset.status));
    await press(one); await until(page, () => !!document.querySelector("#toast-stay") && !S.busy); check(N + "no answer: it may or may not be saved", /may or may not be saved/.test(await tray(page)), await tray(page));
    await press(two); await page.waitForTimeout(80); const waits = (await at(page)).busy; await idle(page);
    check(N + "the next one waits, and says why it is not sent", waits && count(st, "missed_status") === 1 && (await tray(page)).includes("Not saved for " + RICH + ": the earlier save has not answered yet. Try again in a moment."), await tray(page));
    await press(two); await page.waitForTimeout(80); g.open(); await idle(page); await calm(page);
    check(N + "the first lands, then the second: the later press stands", status() === two && count(st, "missed_status") === 2, JSON.stringify([one, two, status()]));
    check(N + "the line that it may or may not be saved is gone", !/may or may not/.test(await tray(page)), await tray(page));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ an entry whose answer was lost, saved again
  await run("late 7: an important date, the answer lost", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, st, errors } = await open(browser, { lang }), F = ADDS["a date"], N = `a date whose answer was lost, ${lang}: `, dates = () => mock.DATES.filter((x) => x.client_id === A).length, had = dates();
      const lose = () => { const was = st.n.date_add || 0; st.on = (b, n) => (b.action === "date_add" && n === was + 1 ? "lost" : null); };
      await go(page, A); lose(); await F.open(page); await calm(page); await page.fill(F.box, " Zz Husband " + lang + " "); await page.click(SAVE); await free(page); await page.click(SAVE); await idle(page); await calm(page);
      check(N + "Save again finds it", dates() === had + 1 && count(st, "date_add") === 1 && !(await at(page)).edit && (await said(page)) === (lang === "ru" ? "Уже было сохранено." : "It was already saved."), JSON.stringify([dates() - had, await said(page)]));
      lose(); await F.open(page); await calm(page); await page.click(SAVE); await free(page); await page.fill("#pd-date", "15.03.1980"); await page.click(SAVE); await idle(page); await calm(page);
      check(N + "another day is another date, and it is said that the first is there too", dates() === had + 3 && (await tray(page)).startsWith(lang === "ru" ? "Ваш прежний вариант тоже сохранён." : "Your earlier version was saved too."), JSON.stringify([dates() - had, await tray(page)]));
      // an identical one of before, which the page had not read yet: asked
      await page.evaluate(() => { const b = document.querySelector("#toast-stay button"); if (b) b.click(); });
      mock.handle({ action: "date_add", id: A, kind: "partner_birthday", label: "Zz unread " + lang, day: 14, month: 3, year: null, token: token() });
      const n0 = st.n.client, d0 = st.n.date_add; st.on = (b, n) => (b.action === "client" && n === n0 + 1 ? { answer: [500, { error: "Zz server." }] } : b.action === "date_add" && n === d0 + 1 ? { answer: [500, { error: "Zz server." }] } : null);
      await F.open(page); await calm(page); await page.fill(F.box, "Zz unread " + lang); await page.click(SAVE); await free(page); await page.click(SAVE); await page.waitForSelector(".kit-confirm", { timeout: 2000 }).catch(() => {});
      const q = norm(await page.evaluate(() => (document.querySelector(".kit-confirm") || {}).textContent || ""));
      check(N + "not known whether it is older: asked, with the date and who added it", q.includes(lang === "ru" ? "Такая дата уже есть. Сохранить и вашу?" : "The same date is there already. Save yours too?") && q.includes("Zz unread " + lang) && q.includes("Tester"), q);
      if (q) await page.click(".kit-confirm [data-kit-cancel]"); await idle(page);
      check(N + "Keep one: nothing is added; no script errors", dates() === had + 4 && errors.length === 0, JSON.stringify([dates() - had, errors]));
      await ctx.close();
    }
  });

  await run("late 8: a new client", async () => {
    const people = (name) => mock.handle({ action: "clients", q: name, status: "all", limit: 9, token: token() })[1].total;
    for (const lang of ["en", "ru"]) {
      const { ctx, page, st, errors } = await open(browser, { lang }), N = `a late save, a new client, ${lang}: `, name = (i) => "Zz Newcomer " + "abcdef"[i] + lang;
      const fill = async (n) => { await page.evaluate(() => openAddClient()); await page.fill("#add-name", n); await page.click("#add-ok"); }, err = () => text(page, "#add-err");
      const cut = () => until(page, () => !S.addBusy && !!document.querySelector("#add-err"));
      let g = first(st, "client_add"); await fill(name(0)); await cut();
      check(N + "after the limit it may or may not be saved, the form is free", /may or may not be saved|возможно, сохранён, возможно, нет/.test(await err()) && (await page.inputValue("#add-name")) === name(0), await err());
      await page.click("#add-ok"); await page.waitForTimeout(100); const waits = await page.evaluate(() => S.addBusy) && count(st, "client_add") === 1;
      g.open(); await until(page, () => !S.add && !!S.card); await calm(page);
      check(N + "pressed again: it waits, the client is there once, and their page opens", waits && people(name(0)) === 1 && (await text(page, "#drawer-title")) === name(0) && count(st, "client_add") === 1, JSON.stringify([waits, people(name(0)), await text(page, "#drawer-title")]));
      await leave(page);
      g = first(st, "client_add"); await fill(name(1)); await cut(); await page.click("#add-ok"); await page.waitForTimeout(80); await cut();
      check(N + "still no answer: said plainly, nothing is sent", (await err()) === NOT_YET[lang] && count(st, "client_add") === 2, await err());
      g.open(); await until(page, () => !S.add && !!S.card); await calm(page);
      check(N + "its answer comes: their page opens as after any save", people(name(1)) === 1 && (await text(page, "#drawer-title")) === name(1), await text(page, "#drawer-title"));
      await leave(page);
      // another name typed meanwhile: the first is on file, and the form says so
      g = first(st, "client_add"); await fill(name(2)); await cut(); await page.fill("#add-name", name(3)); g.open(); await until(page, () => /PRS-/.test((document.querySelector("#add-err") || {}).innerText || "")); await calm(page);
      const says = await err(); check(N + "another name typed meanwhile: the form says that the first is on file and offers it", new RegExp((lang === "ru" ? "Уже есть в базе" : "Already on file") + ": PRS-\\d+").test(says) && (await page.inputValue("#add-name")) === name(3) && !!(await page.$("#addwrap [data-act=add-force]")) && !!(await page.$("#addwrap .actions [data-open]")), says);
      await page.click("#add-cancel"); await page.waitForFunction(() => !S.add && !S.popping);
      // left meanwhile
      g = first(st, "client_add"); await fill(name(4)); await cut(); await page.click("#add-cancel"); await page.waitForFunction(() => !S.add && !S.popping); g.open(); await calm(page); await calm(page);
      check(N + "the form was left: it is said by its number", /^(Saved|Сохранено): PRS-\d+\.$/.test(await said(page)) && people(name(4)) === 1, await said(page));
      g = first(st, "client_add"); await page.evaluate(() => openAddClient()); await page.fill("#add-name", name(5)); await page.click("#add-ok"); await page.waitForTimeout(60); await page.evaluate(() => closeAddClient()); await until(page, () => /may or may not|возможно, нет/.test((document.querySelector("#toast-stay") || {}).innerText || ""));
      g.open(); const off = await until(page, () => !document.querySelector("#toast-stay")); check(N + "and the line that it may or may not be saved goes", off && /PRS-/.test(await said(page)), await tray(page));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // locked while a note, a contact or a date is on its way: the page forgets what was typed, and the person who comes back types it again
  for (const [name, F] of Object.entries(ADDS)) await run("late 9: " + name + ", locked, typed again", async () => {
    const { ctx, page, st, errors } = await open(browser), N = `locked, ${name} typed again: `, had = F.n("Zz same");
    const write = async (t) => { await F.open(page); await calm(page); await page.fill(F.box, t); await page.click(SAVE); };
    await go(page, A); const g = first(st, F.action); await write("Zz same"); await free(page);
    await page.evaluate(() => { window.__s = JSON.stringify(S.session); lockNow(); }); await calm(page);
    await page.evaluate(() => { S.session = { ...JSON.parse(window.__s) }; start(); }); await until(page, () => !S.locked); await calm(page);
    await go(page, A); await write("Zz same"); await page.waitForTimeout(80);
    g.open(); await until(page, () => !!document.querySelector(".kit-confirm") || (!S.busy && !S.edit)); await calm(page);
    check(N + "it is there once, or the page asks", F.n("Zz same") === had + 1 && (!!(await page.$(".kit-confirm")) || (await said(page)) === "It was already saved."), F.n("Zz same") - had + " " + await said(page));
    check(N + "no script errors", !errors.length, errors);
    await ctx.close();
  });
  await run("late 10: the line breaks after the limit", async () => {
    const { ctx, page, errors } = await open(browser), g = gate(); let k = 0;
    await go(page, A);
    await page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (r) => { const b = JSON.parse(r.request().postData() || "{}"); if (b.action === "add_note" && !k++) { await g.p; return r.abort("timedout"); } return r.fallback(); });
    await ADDS["a note"].open(page); await page.fill("#note-text", "Zz line"); await page.click(SAVE); await free(page);
    g.open(); await calm(page);
    check("the line breaks after the limit: that request alone does not bring the band of a lost connection", await page.evaluate(() => document.querySelector("#net").hidden));
    check("the line breaks after the limit: no script errors", !errors.length, errors);
    await ctx.close();
  });
  await run("late 11: said to be saved, then another note", async () => {
    const { ctx, page, st, errors } = await open(browser), F = ADDS["a note"], N = "saved while the page was left: ";
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 3000; });
    await go(page, A); const g = first(st, F.action); await F.open(page); await page.fill(F.box, "Zz one"); await page.click(SAVE); await page.waitForTimeout(60); await shut(page);
    await go(page, A); g.open(); await calm(page);
    check(N + "a line says so", (await said(page)) === "Saved: " + A + ".", await said(page));
    await F.open(page); await calm(page); await page.fill(F.box, "Zz two"); await page.click(SAVE); await idle(page); await calm(page);
    check(N + "another note is saved without a word about the first", F.n("Zz one") === 1 && F.n("Zz two") === 1 && (await said(page)) === "Saved." && (await tray(page)) === "", await said(page) + " / " + await tray(page));
    check(N + "no script errors", !errors.length, errors);
    await ctx.close();
  });
  await run("late 12: another new client does not wait", async () => {
    const { ctx, page, st, errors } = await open(browser), g = gate(); let k = 0;
    const people = (name) => mock.handle({ action: "clients", q: name, status: "all", limit: 9, token: token() })[1].total;
    const add = async (name) => { await page.evaluate(() => openAddClient()); await page.fill("#add-name", name); await page.click("#add-ok"); };
    st.on = (b) => (b.action === "client_add" && !k++ ? { late: g.p } : null);
    await add("Zz Newcomer Aa"); await until(page, () => !S.addBusy && !!document.querySelector("#add-err"));
    await page.click("#add-cancel"); await page.waitForFunction(() => !S.add && !S.popping);
    await add("Zz Another Bb"); await until(page, () => !S.add && !!S.card);
    check("two new clients: the second is saved while the first has no answer yet", people("Zz Another Bb") === 1 && people("Zz Newcomer Aa") === 0, people("Zz Another Bb") + " " + people("Zz Newcomer Aa"));
    g.open(); await calm(page); await calm(page);
    check("two new clients: each is there once, and the page of the second stays", people("Zz Newcomer Aa") === 1 && people("Zz Another Bb") === 1 && /Another Bb/.test(await text(page, "#drawer-title")), await text(page, "#drawer-title"));
    check("two new clients: no script errors", !errors.length, errors);
    await ctx.close();
  });
  // the same, the first still on its way after the wait: the next press looks as well
  for (const [name, F] of Object.entries(ADDS)) await run("late 13: " + name + ", locked, pressed twice", async () => {
    const { ctx, page, st, errors } = await open(browser), N = `locked, ${name} typed again, pressed twice: `, had = F.n("Zz same");
    const write = async (t) => { await F.open(page); await calm(page); await page.fill(F.box, t); await page.click(SAVE); };
    await go(page, A); const g = first(st, F.action); await write("Zz same"); await free(page);
    await page.evaluate(() => { window.__s = JSON.stringify(S.session); lockNow(); }); await calm(page);
    await page.evaluate(() => { S.session = { ...JSON.parse(window.__s) }; start(); }); await until(page, () => !S.locked); await calm(page);
    await go(page, A); await write("Zz same"); await free(page);
    check(N + "not saved yet, the text stays", (await at(page)).err === NOT_YET.en && (await page.inputValue(F.box)) === "Zz same", (await at(page)).err);
    g.open(); await calm(page); await calm(page);
    await page.click(SAVE); await until(page, () => !!document.querySelector(".kit-confirm") || (!S.busy && !S.edit)); await calm(page);
    check(N + "it is there once, or the page asks", F.n("Zz same") === had + 1 && (!!(await page.$(".kit-confirm")) || (await said(page)) === "It was already saved."), F.n("Zz same") - had + " " + await said(page));
    check(N + "no script errors", !errors.length, errors);
    await ctx.close();
  });
  // after a lock the first one may be somebody else's: only the person's own is taken for saved
  await run("late 14: another person's note with the same words", async () => {
    const { ctx, page, st, errors } = await open(browser), F = ADDS["a note"], N = "another person's note with the same words: ";
    const g = first(st, F.action); await go(page, A); await F.open(page); await page.fill(F.box, "Zz same"); await page.click(SAVE); await free(page);
    await page.evaluate(() => { window.__s = JSON.stringify(S.session); lockNow(); }); await calm(page);
    await page.evaluate(() => { S.session = { ...JSON.parse(window.__s), name: "Zz Somebody Else" }; start(); }); await until(page, () => !S.locked); await calm(page);
    await page.evaluate(() => { S.session.name = "Zz Somebody Else"; if (S.ref) S.ref.my_rep = null; });
    await go(page, A); await F.open(page); await calm(page); await page.fill(F.box, "Zz same"); await page.click(SAVE); await page.waitForTimeout(80);
    g.open(); await until(page, () => !!document.querySelector(".kit-confirm") || (!S.busy && !S.edit)); await calm(page);
    check(N + "the page asks, and does not say that it was saved already", !!(await page.$(".kit-confirm")) || F.n("Zz same") === 2, await said(page));
    check(N + "no script errors", !errors.length, errors);
    await ctx.close();
  });
  await run("late 15: another new client, refused, pressed again", async () => {
    const { ctx, page, st, errors } = await open(browser), g = gate(); let k = 0;
    st.on = (b) => { if (b.action !== "client_add") return null; k++; return k === 1 ? { late: g.p } : k === 2 ? { answer: [409, { error: "Already on file: DLD-0003" }] } : null; };
    const add = async (name) => { await page.evaluate(() => openAddClient()); await page.fill("#add-name", name); await page.click("#add-ok"); };
    await add("Zz Newcomer Cc"); await until(page, () => !S.addBusy && !!document.querySelector("#add-err"));
    await page.click("#add-cancel"); await page.waitForFunction(() => !S.add && !S.popping);
    await add("Zz Another Dd"); await page.waitForSelector("[data-act=add-force]"); await page.click("[data-act=add-force]");
    await until(page, () => !S.add && !!S.card); await calm(page);
    check("another new client, refused and pressed again: it does not wait for the one that hangs", /Another Dd/.test(await text(page, "#drawer-title")) && count(st, "client_add") === 3, await text(page, "#add-err") + " " + count(st, "client_add"));
    g.open(); await calm(page);
    check("another new client, refused and pressed again: no script errors", !errors.length, errors);
    await ctx.close();
  });
};
