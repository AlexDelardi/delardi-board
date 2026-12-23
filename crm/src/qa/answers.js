// The CRM's checks, answers that come late, crossed, cut or refused (6.5a, A2): a save, a look-up or a refresh of one
// client never moves or draws over another page; every refusal is said; a note is not written twice after a lost answer.
// Run by qa/test.js: node qa/test.js answers
const { mock, BUILT, PAGE_URL, check, setup, settled, drawerIdle, cardTab, norm, yes, gates } = require("./lib");

const DESK = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
const A = "DLD-0003", B = "DLD-0004";
const H = { "Access-Control-Allow-Origin": "*" };
const REFUSED = [409, { error: "A contact can be removed only within 15 minutes of logging it." }];
// The stand-in with a hand on its answers. st.on(body) says what happens to a call: nothing (answered at once), or
// { hold: promise }: worked out now, sent when the promise ends; { late: promise }: it reaches the service only then; { answer: [status, data] }: a refusal;
// { cut: "before" }: it never arrives; { cut: "after" }: it is done and the answer is lost; { cut: "body" }: done, and the answer breaks off half-way.
async function open(browser, size, opts) {
  const s = await setup(browser, size || DESK, opts || {});
  s.page.setDefaultTimeout(6000);
  const st = { on: null }, calls = [];
  await s.page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: H, body: "ok" });
    const body = JSON.parse(req.postData() || "{}");
    calls.push(body);
    const x = (st.on && st.on(body)) || {};
    if (x.cut === "before") return route.abort();
    if (x.late) await x.late;
    const [status, data] = x.answer || mock.handle(body);
    const text = (st.map || String)(JSON.stringify(data));
    if (x.hold) await x.hold;
    if (x.cut === "after") return route.abort();
    await route.fulfill({ status, contentType: "application/json", headers: H, body: x.cut === "body" ? text.slice(0, 40) : text }).catch(() => {});
  });
  await settled(s.page);
  await s.page.evaluate(() => { S.ctAll = true; });       // the whole timeline: after 19:00 UTC a contact of "today" (Tashkent) stands above a note of now
  return { ...s, st, calls };
}
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
const hold = (st, action, id) => { const g = gate(); st.on = (b) => (b.action === action && (!id || b.id === id) ? { hold: g.p } : null); return g; };
const go = async (page, id) => { await page.evaluate((i) => { openCard(i); }, id); await page.waitForFunction((i) => S.card && S.card.client.client_id === i, id); await page.waitForSelector("#drawer .drawer-body[role=tabpanel]"); };
const sent = async (page, calls, action, n) => { for (let i = 0; i < 100 && calls.filter((c) => c.action === action).length < (n || 1); i++) await page.waitForTimeout(20); };
const count = (calls, action) => calls.filter((c) => c.action === action).length;
const calm = (page) => page.waitForTimeout(250);          // longer than any quick answer takes
const at = (page) => page.evaluate(() => ({ id: S.cardId, card: S.card && S.card.client.client_id, title: (document.querySelector("#drawer-title") || {}).textContent || "",
  hash: location.hash, ov: S.ov.join(), len: history.length, busy: S.busy, edit: S.edit && S.edit.kind, tab: S.cardTab, y: Math.round(window.scrollY), shown: document.querySelector("#drawer").classList.contains("open") }));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const said = (page) => page.evaluate(() => { const t = document.querySelector("#toast"); return t.classList.contains("show") ? t.textContent : ""; });
const stays = (page) => page.evaluate(() => { const n = document.querySelector("#toast-stay"); if (!n) return ""; const r = n.getBoundingClientRect(), p = [...n.querySelectorAll("p")];
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return r.width && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && n.contains(top) ? p.map((x) => x.textContent).join(" | ") : "(not in sight) " + n.textContent; });
const SAVE = "#drawer form.editor button[type=submit]";
async function note(page, text) { await page.click("#drawer .add-note"); await page.waitForSelector("#note-text"); await page.fill("#note-text", text); await page.click(SAVE); }
async function contact(page, text, how) { await page.click("#drawer .log-contact"); await page.waitForSelector("#ct-note"); await page.check('input[name=ct-ch][value="' + (how || "call") + '"]'); await page.fill("#ct-note", text); await page.click(SAVE); }
const notesOf = (id, text) => mock.handle({ action: "client", id, token: mock.signIn("demo").token })[1].events.filter((e) => e.action === "note" && e.note === text).length;
const contactsOf = (id, text) => mock.CONTACTS.filter((x) => x.client_id === id && x.note === text).length;
const leave = async (page) => { await page.click("#card-back"); if (await page.waitForSelector(".kit-confirm", { timeout: 400 }).catch(() => null)) await yes(page); await page.waitForFunction(() => !S.cardId && !S.popping); };

module.exports = async (run, browser) => {
  // ------------------------------------------------------------------ the quick case, as it was
  await run("answers: a quick save", async () => {
    const P = "answers, a quick save: ";
    const { ctx, page, calls, errors } = await open(browser);
    await go(page, A);
    const before = await at(page);
    await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz quick note"); await sent(page, calls, "client", 2);
    const reads = count(calls, "client"); await page.click(SAVE);
    await page.waitForFunction(() => !S.edit && !S.busy); await drawerIdle(page); await calm(page);
    const now = await at(page);
    check(P + "one write; the client is read when the form opens, not before the write", count(calls, "add_note") === 1 && count(calls, "client") === 2 && reads === 2, JSON.stringify(calls.map((c) => c.action)));
    check(P + "the form is closed, its history step gone, the client on screen", now.id === A && now.ov === "card" && now.hash === "#" + A && now.tab === before.tab && !now.edit, JSON.stringify(now));
    check(P + "Saved. is said, nothing stays", (await said(page)) === "Saved." && !(await page.$("#toast-stay")));
    check(P + "the note is on the page", (await page.textContent("#drawer .timeline")).includes("Zz quick note"));
    await page.dblclick("#drawer .add-note"); await page.fill("#note-text", "Zz double click"); await page.dblclick(SAVE); await calm(page);
    check(P + "a double click saves once", notesOf(A, "Zz double click") === 1);
    await contact(page, "Zz quick contact"); await page.waitForFunction(() => !S.edit && !S.busy);
    check(P + "a contact: one write, Contact logged.", count(calls, "contact_add") === 1 && (await said(page)) === "Contact logged.", await said(page));
    check(P + "no console errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  });

  // --------------------------------------------------------------- a save that answers late (F2)
  await run("answers: a slow save, then another client", async () => {
    const P = "answers, slow save on A, then B: ";
    const { ctx, page, st, calls, errors } = await open(browser);
    await go(page, A);
    const g = hold(st, "add_note", A);
    await note(page, "Zz slow for A"); await sent(page, calls, "add_note");
    await leave(page);
    await go(page, B);
    const b = await at(page);
    check(P + "B's buttons are not switched off by A's save", !b.busy && (await page.$$eval("#drawer button:disabled", (n) => n.length)) === 0 && (await page.getAttribute("#drawer", "aria-busy")) === "false", JSON.stringify(b));
    await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz typing on B");
    const typing = await at(page);
    g.open(); await calm(page);
    const after = await at(page);
    check(P + "the page, the address and the history do not move", same(typing, after), JSON.stringify([typing, after]));
    check(P + "B is not drawn over", after.card === B && (await page.inputValue("#note-text")) === "Zz typing on B" && (await page.evaluate(() => document.activeElement.id)) === "note-text");
    check(P + "what became of it is said, by reference", (await said(page)) === "Saved: " + A + ".", await said(page));
    check(P + "A's note is stored once", notesOf(A, "Zz slow for A") === 1);
    st.on = null;
    await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy);
    check(P + "B saves as usual", notesOf(B, "Zz typing on B") === 1 && (await at(page)).id === B);
    check(P + "no console errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  });
  await run("answers: a slow save, B just open", async () => {
    const P = "answers, slow save on A, B just open: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const g = hold(st, "add_note", A);
    await note(page, "Zz slow, B just open"); await sent(page, calls, "add_note");
    await leave(page); await go(page, B); await calm(page);
    const b = await at(page);
    g.open(); await calm(page);
    const after = await at(page);
    check(P + "the screen, the address and the history stay on B", after.id === B && after.card === B && after.hash === "#" + B && after.title === b.title && after.len === b.len && after.ov === b.ov, JSON.stringify([b, after]));
    await page.goBack(); await page.waitForFunction(() => !S.cardId);
    check(P + "Back leads to the list", !(await at(page)).hash);
    await ctx.close();
  });
  await run("answers: a slow save on A, one on B at the same time", async () => {
    const P = "answers, saves on A and B at once: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const ga = gate(), gb = gate();
    st.on = (b) => (b.action === "add_note" ? { hold: b.id === A ? ga.p : gb.p } : null);
    await note(page, "Zz both A"); await sent(page, calls, "add_note");
    await leave(page); await go(page, B);
    await note(page, "Zz both B"); await sent(page, calls, "add_note", 2);
    ga.open(); await calm(page);
    let s = await at(page);
    check(P + "A's answer leaves B's own save under way", s.id === B && s.busy && s.edit === "note" && count(calls, "add_note") === 2, JSON.stringify(s));
    gb.open(); await page.waitForFunction(() => !S.busy); await calm(page);
    s = await at(page);
    check(P + "B's answer closes B's form", s.id === B && !s.edit && s.ov === "card" && notesOf(B, "Zz both B") === 1, JSON.stringify(s));
    await ctx.close();
  });
  await run("answers: a slow save, then the list", async () => {
    const P = "answers, slow save on A, then the list: ";
    const { ctx, page, st, calls, errors } = await open(browser);
    await page.click('table.clients tr[data-id="' + A + '"]'); await drawerIdle(page);
    const g = hold(st, "add_note", A);
    await note(page, "Zz slow, then the list"); await sent(page, calls, "add_note");
    await leave(page); await calm(page);
    const list = await at(page);
    g.open(); await calm(page);
    const after = await at(page);
    check(P + "the list stays: no page opens by itself, nothing moves", same(list, after) && !after.shown && !after.id && !after.card && after.hash === "", JSON.stringify([list, after]));
    check(P + "Saved: with the reference", (await said(page)) === "Saved: " + A + ".", await said(page));
    check(P + "no console errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  });
  await run("answers: a slow save, away and back", async () => {
    const P = "answers, slow save on A, away and back on A: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const g = hold(st, "add_note", A);
    const old = gate();
    await note(page, "Zz away and back"); await sent(page, calls, "add_note");
    await leave(page); await go(page, A);
    await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz second one");
    g.open(); await calm(page);
    let s = await at(page);
    check(P + "the second form keeps its text and its place", s.edit === "note" && s.ov === "card,edit" && (await page.inputValue("#note-text")) === "Zz second one", JSON.stringify(s));
    await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    check(P + "the first note is on the page after it", (await page.textContent("#drawer .timeline")).includes("Zz away and back"));
    // the page opened again before the save was done: its older read may land after the save's answer
    const g2 = gate(); let reads = 0;
    st.on = (b) => (b.action === "add_note" ? { hold: g2.p } : b.action === "client" && ++reads === 1 ? { answer: older, hold: old.p } : null);
    const older = mock.handle({ action: "client", id: A, token: mock.signIn("demo").token });
    const frozen = [older[0], JSON.parse(JSON.stringify(older[1]))]; older[1] = frozen[1];
    await note(page, "Zz read crossed"); await sent(page, calls, "add_note", 2);
    await leave(page);
    await page.evaluate((i) => { openCard(i); }, A); await calm(page);
    g2.open(); await calm(page); old.open(); await calm(page);
    s = await at(page);
    check(P + "an older read of A does not hide the note", s.card === A && (await page.textContent("#drawer .timeline")).includes("Zz read crossed"), JSON.stringify(s));
    await ctx.close();
  });
  await run("answers: a refused save after leaving", async () => {
    const P = "answers, A's save refused, B open: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const g = gate();
    st.on = (b) => (b.action === "add_note" ? { hold: g.p, answer: [409, { error: "Keep a note under 1,000 characters." }] } : null);
    await note(page, "Zz refused"); await sent(page, calls, "add_note");
    await leave(page); await go(page, B);
    await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz on B");
    g.open(); await calm(page);
    check(P + "said by reference, with the reason", (await stays(page)) === "Not saved for " + A + ": Keep a note under 1,000 characters.", await stays(page));
    check(P + "B's open form shows no error of A's", !(await page.$("#drawer .form-err")) && (await at(page)).id === B);
    await page.waitForTimeout(3000);
    check(P + "it stays until closed", (await stays(page)).startsWith("Not saved for " + A));
    const box = await page.locator("#toast-stay button").boundingBox();
    check(P + "its close button is big enough for a finger", box.width >= 44 && box.height >= 44, JSON.stringify(box));
    await page.click("#toast-stay button");
    check(P + "closed by its button, the form is as it was", !(await page.$("#toast-stay")) && (await page.inputValue("#note-text")) === "Zz on B");
    await ctx.close();
  });
  await run("answers: a lost save after leaving, in Russian", async () => {
    const P = "answers, A's answer lost, the list open: ";
    const { ctx, page, st, calls } = await open(browser);
    await page.evaluate(() => setLang("ru"));
    const g = gate();
    st.on = (b) => (b.action === "add_note" ? { hold: g.p, cut: "after" } : null);
    for (const [k, id] of [A, B].entries()) { await go(page, id); await note(page, "Zz lost " + id); await sent(page, calls, "add_note", k + 1); await leave(page); }
    g.open(); await calm(page);
    const t = await stays(page);
    check(P + "it does not claim either way, in Russian", t.split(" | ").length === 2 && /^Нет ответа по DLD-000[34]:/.test(t) && t.includes(A) && t.includes(B) && !/Не сохранено/.test(t), t);
    await page.click("#toast-stay button");
    check(P + "each is closed on its own", (await page.$$("#toast-stay p")).length === 1);
    await page.click("#toast-stay button");
    st.on = (b) => (b.action === "add_note" ? { hold: g2.p, answer: REFUSED } : null);
    const g2 = gate(); await go(page, A); await note(page, "Zz"); await sent(page, calls, "add_note", 3); await leave(page); g2.open(); await calm(page);
    check(P + "a refusal in Russian", (await stays(page)) === "Не сохранено для " + A + ": Контакт можно удалить только в течение 15 минут.", await stays(page));
    await ctx.close();
  });
  await run("answers: a lock during a save", async () => {
    const P = "answers, lock during a save: ";
    for (const how of ["saved", "refused", "lost"]) {
      const { ctx, page, st, calls, errors } = await open(browser);
      await go(page, A);
      const g = gate(), rest = gate();
      st.on = (b) => (b.action === "add_note" ? { hold: g.p, ...(how === "refused" ? { answer: REFUSED } : how === "lost" ? { cut: "after" } : {}) } : null);
      await note(page, "Zz locked " + how); await sent(page, calls, "add_note");
      await page.evaluate(() => lockNow());
      const n = calls.length;
      g.open(); await calm(page); rest.open();
      const m = await page.evaluate(() => ({ locked: S.locked, card: S.card, id: S.cardId, edit: S.edit, ref: S.ref, stats: S.stats, recent: S.recentRows, busy: S.busy, hash: location.hash, text: document.querySelector("#drawer").textContent, stay: !!document.querySelector("#toast-stay") }));
      check(P + how + ": nothing of the client comes back", m.locked && !m.card && !m.id && !m.edit && !m.ref && !m.stats && !(m.recent || []).length && !m.busy && !m.hash && !m.text && !m.stay, JSON.stringify(m).slice(0, 300));
      check(P + how + ": nothing more is asked of the server", calls.length === n, JSON.stringify(calls.slice(n).map((c) => c.action)));
      check(P + how + ": the page is locked, no errors", (await gates(page)).includes("crm") && errors.length === 0, errors.join("; "));
      await ctx.close();
    }
    // what stays on screen goes with the lock; and the quiet reads behind a save
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    st.on = (b) => (b.action === "date_remove" ? { answer: REFUSED } : null);
    await page.evaluate(() => act("date_remove", { date: 1 }, "x"));
    check(P + "a message that stays is up", !!(await stays(page)));
    const g = gate();
    st.on = (b) => (["reference", "stats", "clients", "insights"].includes(b.action) ? { hold: g.p } : null);
    await note(page, "Zz lock behind"); await page.waitForFunction(() => !S.busy && !S.edit); await sent(page, calls, "stats", 1);
    await page.evaluate(() => { loadInsights(); loadRecent(); });
    await page.waitForTimeout(60);
    await page.evaluate(() => lockNow());
    check(P + "it goes with the lock", !(await page.$("#toast-stay")));
    g.open(); await calm(page);
    const m = await page.evaluate(() => ({ ref: S.ref, stats: S.stats, ins: S.ins, recent: S.recentRows }));
    check(P + "the figures, Insights and the recent names asked for before the lock stay out", !m.ref && !m.stats && !m.ins && !(m.recent || []).length, JSON.stringify(m).slice(0, 300));
    await ctx.close();
  });
  await run("answers: Back during a save", async () => {
    const P = "answers, the browser's Back during a save: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const g = hold(st, "add_note", A);
    await note(page, "Zz back in a save"); await sent(page, calls, "add_note");
    await page.goBack(); await page.waitForSelector(".kit-confirm");
    g.open(); await calm(page);
    if (await page.$(".kit-confirm")) await yes(page);
    await calm(page);
    const s = await at(page);
    check(P + "one step back, not two: the form is gone, the client stays", s.id === A && s.ov === "card" && s.hash === "#" + A && !s.edit, JSON.stringify(s));
    // Leave said first, the answer after it
    const g2 = hold(st, "add_note", A);
    await note(page, "Zz back in a save 2"); await sent(page, calls, "add_note", 2);
    await page.goBack(); await yes(page); g2.open(); await calm(page);
    const t = await at(page);
    check(P + "Leave, then the answer: the same place", t.id === A && t.ov === "card" && t.hash === "#" + A && !t.edit && !t.busy && (await page.textContent("#drawer .timeline")).includes("Zz back in a save 2"), JSON.stringify(t));
    await ctx.close();
  });
  await run("answers: a slow merge", async () => {
    const P = "answers, slow merge: ";
    const { ctx, page, st, calls } = await open(browser);
    const look = async (id, other) => { await go(page, id); await cardTab(page, "cleanup"); await page.click('#drawer .dups button'); await page.fill("#lookup-ref", other); await page.keyboard.press("Enter"); await page.waitForSelector("#drawer form.merge"); };
    await look("DLD-0041", "DLD-0040");
    const g = hold(st, "merge");
    await page.click(SAVE); await yes(page); await sent(page, calls, "merge");
    await leave(page); await go(page, B);
    const b = await at(page);
    g.open(); await calm(page);
    check(P + "the other client stays on screen", same(b, await at(page)), JSON.stringify([b, await at(page)]));
    check(P + "what became of it names the record that stayed", (await said(page)) === "Merged. DLD-0040 now holds both records.", await said(page));
    st.on = null;
    await look("DLD-0043", "DLD-0042");
    await page.click(SAVE); await yes(page); await page.waitForFunction(() => S.cardId === "DLD-0042" && !S.busy && !S.popping); await calm(page);
    const s = await at(page);
    check(P + "a quick merge ends on the record that stayed, as before", s.hash === "#DLD-0042" && s.ov.split(",").pop() === "card" && !s.edit, JSON.stringify(s));
    await ctx.close();
  });

  // --------------------------------------------------------------- the look-up before a merge (F2)
  await run("answers: a slow look-up", async () => {
    const P = "answers, slow look-up: ";
    const { ctx, page, st, calls, errors } = await open(browser);
    const start = async (ref) => { await cardTab(page, "cleanup"); await page.click("#drawer .dups button"); await page.fill("#lookup-ref", ref); };
    await go(page, A);
    let g = hold(st, "peek");
    await start("DLD-0005"); await page.keyboard.press("Enter"); await sent(page, calls, "peek");
    await leave(page); await go(page, B);
    const b = await at(page);
    g.open(); await calm(page);
    check(P + "asked on A, B open: no merge form on B", same(b, await at(page)) && !(await page.$("#drawer form.merge")), JSON.stringify([b, await at(page)]));
    g = hold(st, "peek"); await start("DLD-0005"); await page.keyboard.press("Enter"); await sent(page, calls, "peek", 2);
    await page.click("#drawer .dups form .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    g.open(); await calm(page);
    let s = await at(page);
    check(P + "cancelled: the merge form does not open", !s.edit && s.ov.split(",").pop() === "card" && !(await page.$("#drawer form.merge")), JSON.stringify(s));
    // refused after it was cancelled: nothing is said where it does not belong
    g = gate(); st.on = (x) => (x.action === "peek" ? { hold: g.p, answer: [404, { error: "No record with that reference." }] } : null);
    await start("DLD-0999"); await page.keyboard.press("Enter"); await sent(page, calls, "peek", 3);
    await page.click("#drawer .dups form .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    await page.click("#drawer .dups button"); await page.waitForSelector("#lookup-ref");
    g.open(); await calm(page);
    check(P + "refused after it was cancelled: a new look-up form shows no error", !(await page.$("#drawer .form-err")) && (await at(page)).edit === "lookup");
    // two quick Enters
    g = hold(st, "peek"); const n = count(calls, "peek");
    await page.fill("#lookup-ref", "DLD-0005"); await page.keyboard.press("Enter"); await page.keyboard.press("Enter"); await page.waitForTimeout(120);
    check(P + "two quick Enters send one", count(calls, "peek") === n + 1, String(count(calls, "peek") - n));
    g.open(); await page.waitForSelector("#drawer form.merge");
    s = await at(page);
    const legend = norm(await page.textContent("#drawer form.merge"));
    check(P + "and the merge form is this client's, with the record asked for", s.id === B && legend.includes("This one (" + B + ")") && legend.includes("The other one (DLD-0005)") && s.ov.endsWith("card,edit"), legend.slice(0, 160));
    await page.click("#drawer form.merge .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    // another reference typed while the first is looked up
    const g1 = gate(), g2 = gate(); st.on = (x) => (x.action === "peek" ? { hold: x.id === "DLD-0005" ? g1.p : g2.p } : null);
    await start("DLD-0005"); await page.keyboard.press("Enter"); await sent(page, calls, "peek", n + 2);
    await page.fill("#lookup-ref", "DLD-0006"); await page.keyboard.press("Enter"); await sent(page, calls, "peek", n + 3);
    g1.open(); await calm(page);
    check(P + "the first answer is dropped once another record is asked for", !(await page.$("#drawer form.merge")) && (await page.inputValue("#lookup-ref")) === "DLD-0006");
    g2.open(); await page.waitForSelector("#drawer form.merge");
    check(P + "the second opens the form", (await page.textContent("#drawer form.merge")).includes("The other one (DLD-0006)"));
    await page.click("#drawer form.merge .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    st.on = null; await start(B); await page.keyboard.press("Enter"); await page.waitForSelector("#drawer .form-err");
    check(P + "its own number is still refused in the form", (await page.textContent("#drawer .form-err")) === "Choose two different records.");
    check(P + "no console errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  });

  // ------------------------------------------------------------------ refusals nobody saw (F3)
  for (const [size, opts] of [[DESK, {}], [PHONE, { touch: true }]]) await run("answers: refusals without a form " + size.width, async () => {
    const P = "answers, refused at " + size.width + ": ";
    const id = "DLD-0007";
    mock.CONTACTS.push({ id: 7001, client_id: id, contacted_on: "2026-12-20", by: "Tester", channel: "call", note: "Zz mine", logged_by: "Tester", can_remove: true });
    mock.DATES.push({ id: 7001, client_id: id, kind: "other", label: "Zz day", month: 5, day: 6, year: null, added_by: "Tester" });
    mock.SUGGESTED[id] = [{ ref: "zz-chat-7", display_name: "Zz chat", match_basis: "name", messages_from_client: 3, messages_from_boutique: 2 }];
    const { ctx, page, st, calls, errors } = await open(browser, size, opts);
    let mode = "refuse";
    const WRITES = ["contact_remove", "date_remove", "missed_status", "telegram_reject", "telegram_link", "set_state"];
    st.on = (b) => (!WRITES.includes(b.action) ? null : mode === "cut" ? { cut: "before" } : mode === "ok" ? null : { answer: [409, { error: "Zz refused " + b.action + "." }] });
    const refused = async (what, action, press, who) => {
      await press();
      await sent(page, calls, action); await page.waitForSelector("#toast-stay", { timeout: 1500 }).catch(() => {});
      const t = await stays(page);
      check(P + what + ": said on the page, it stays", t === "Not saved for " + who + ": Zz refused " + action + ".", t || "nothing");
      if (await page.$("#toast-stay button")) await page.click("#toast-stay button");
    };
    await go(page, id); await cardTab(page, "overview");
    await refused("remove a contact", "contact_remove", async () => { await page.click('#drawer [data-act="ct-remove"]'); await yes(page); }, id);
    await refused("remove a date", "date_remove", async () => { await page.click('#drawer [data-act="dt-remove"]'); await yes(page); }, id);
    await cardTab(page, "cleanup");
    await refused("Not this client", "telegram_reject", () => page.click('#drawer [data-act="tg-reject"]'), id);
    await refused("link a chat", "telegram_link", async () => { await page.click('#drawer [data-act="tg-link"]'); await yes(page); }, id);
    // no connection at all, while the person has gone to another tab
    mode = "cut";
    await page.click('#drawer [data-act="tg-reject"]'); await page.waitForSelector("#toast-stay", { timeout: 1500 }).catch(() => {});
    check(P + "no connection: said, without a claim either way", /^No answer for DLD-0007:/.test(await stays(page)), await stays(page));
    if (await page.$("#toast-stay button")) await page.click("#toast-stay button");
    mode = "refuse";
    await go(page, mock.RICH_ID); await cardTab(page, "purchases");
    await refused("a missed request handled", "missed_status", () => page.click('#drawer .missed [data-status="followed_up"]'), mock.RICH_ID);
    check(P + "the buttons work again after a refusal", (await page.$$eval("#drawer button:disabled", (n) => n.length)) === 0);
    // a note being typed meanwhile: neither a refusal nor a done removal touches it
    await go(page, id); await cardTab(page, "overview");
    if (size.width > 720) {
      await page.click("#drawer .add-note"); await page.fill("#note-text", "Zz half a note");
      await refused("remove a contact beside an open note", "contact_remove", async () => { await page.click('#drawer [data-act="ct-remove"]'); await yes(page); }, id);
      check(P + "the refusal is not shown as the note's", !(await page.$("#drawer .form-err")) && (await page.inputValue("#note-text")) === "Zz half a note");
      mode = "ok";
      await page.click('#drawer [data-act="ct-remove"]'); await yes(page); await page.waitForFunction(() => !S.busy); await calm(page);
      const s = await at(page);
      check(P + "a done removal leaves the note open", s.edit === "note" && s.ov.endsWith("card,edit") && (await page.inputValue("#note-text").catch(() => "")) === "Zz half a note" && !(await page.$('#drawer [data-act="ct-remove"]')) && (await said(page)) === "Contact removed.", JSON.stringify(s));
      await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    }
    // Restore: refused on Details, where its own place says it
    mode = "ok";
    await cardTab(page, "cleanup"); await page.evaluate(() => act("set_state", { state: "parked", reason: "Zz" }, "x")); await page.waitForSelector('#drawer [data-act="restore"]');
    mode = "refuse";
    await page.click('#drawer [data-act="restore"]'); await calm(page);
    check(P + "Restore: said beside it", (await page.isVisible("#drawer .review .form-err")) && (await page.textContent("#drawer .review .form-err")) === "Zz refused set_state." && !(await page.$("#toast-stay")));
    mode = "ok"; await page.click('#drawer [data-act="restore"]'); await page.waitForSelector('#drawer [data-act="set-aside"]');
    delete mock.SUGGESTED[id];
    for (const list of [mock.CONTACTS, mock.DATES]) { const i = list.findIndex((x) => x.id === 7001); if (i >= 0) list.splice(i, 1); }
    check(P + "no console errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  });

  // --------------------------------------------------------- a second Save after a lost answer (F4)
  await run("answers: saved, the answer lost", async () => {
    const P = "answers, answer lost: ";
    for (const cut of ["after", "body", "500"]) {
      const { ctx, page, st, calls, errors } = await open(browser);
      await go(page, A);
      let n = 0;
      const lose = (b, action) => { if (b.action !== action || n++) return null; if (cut !== "500") return { cut }; mock.handle(b); return { answer: [500, { error: "Something went wrong on the server." }] }; };
      const text = "Zz once, " + cut, call = "Zz one call, " + cut;
      st.on = (b) => lose(b, "add_note");
      await note(page, text); await page.waitForSelector("#drawer .form-err");
      check(P + cut + ", a note: said, the text stays", (await page.inputValue("#note-text")) === text);
      await page.click(SAVE); await page.waitForFunction(() => !S.busy); await calm(page);
      let s = await at(page);
      check(P + cut + ", a note: Save again writes nothing", notesOf(A, text) === 1 && count(calls, "add_note") === 1, String(notesOf(A, text)));
      check(P + cut + ", a note: the form closes, the note is on the page", !s.edit && s.ov === "card" && (await page.textContent("#drawer .timeline")).includes(text), JSON.stringify(s));
      check(P + cut + ", a note: It was already saved.", (await said(page)) === "It was already saved.", await said(page));
      n = 0; st.on = (b) => lose(b, "contact_add");
      await contact(page, call, "whatsapp"); await page.waitForSelector("#drawer .form-err");
      await page.click(SAVE); await page.waitForFunction(() => !S.busy); await calm(page);
      s = await at(page);
      check(P + cut + ", a contact: the same", contactsOf(A, call) === 1 && count(calls, "contact_add") === 1 && !s.edit && (await said(page)) === "It was already saved.", contactsOf(A, call) + " " + (await said(page)));
      check(P + cut + ": no console errors", errors.length === 0, errors.join("; "));
      await ctx.close();
    }
  });
  await run("answers: not saved, the answer lost", async () => {
    const P = "answers, the save never arrived: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    // an older identical note, and an older identical contact, are not this one
    await note(page, "Zz same words"); await page.waitForFunction(() => !S.edit && !S.busy && !S.popping);
    await contact(page, "Zz same call"); await page.waitForFunction(() => !S.edit && !S.busy && !S.popping);
    let n = 0; const first = (action) => { n = 0; st.on = (b) => (b.action === action && !n++ ? { cut: "before" } : null); };
    first("add_note"); await note(page, "Zz same words"); await page.waitForSelector("#drawer .form-err");
    await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy); await calm(page);
    check(P + "an older identical note is not taken for it: it is written", notesOf(A, "Zz same words") === 2 && (await said(page)) === "Saved.", notesOf(A, "Zz same words") + " " + (await said(page)));
    first("contact_add"); await contact(page, "Zz same call"); await page.waitForSelector("#drawer .form-err");
    await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy); await calm(page);
    check(P + "an older identical contact neither", contactsOf(A, "Zz same call") === 2 && (await said(page)) === "Contact logged.", contactsOf(A, "Zz same call") + " " + (await said(page)));
    // someone else's note with the same words, and a contact of another kind, come in meanwhile
    const other = mock.signIn("rep").token;
    first("add_note"); await note(page, "Zz others' words"); await page.waitForSelector("#drawer .form-err");
    mock.handle({ action: "add_note", id: A, note: "Zz others' words", token: other });
    await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy); await calm(page);
    check(P + "a colleague's identical note is not taken for it", notesOf(A, "Zz others' words") === 2, String(notesOf(A, "Zz others' words")));
    first("contact_add"); await contact(page, "Zz other kind"); await page.waitForSelector("#drawer .form-err");
    mock.handle({ action: "contact_add", id: A, on: await page.evaluate(() => todayIso()), channel: "visit", note: "Zz other kind", token: mock.signIn("demo").token });
    await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy); await calm(page);
    check(P + "a contact of another kind neither", contactsOf(A, "Zz other kind") === 2, String(contactsOf(A, "Zz other kind")));
    // the look fails too
    let down = true, tried = false; st.on = (b) => { if (b.action === "add_note" && down) { tried = true; return { cut: "after" }; } return down && tried && b.action === "client" ? { cut: "before" } : null; };
    await note(page, "Zz all down"); await page.waitForSelector("#drawer .form-err");
    const w = count(calls, "add_note");
    await page.click(SAVE); await page.waitForFunction(() => !S.busy); await calm(page);
    check(P + "the look fails too: nothing is written, the text stays, it is said", count(calls, "add_note") === w && (await page.inputValue("#note-text")) === "Zz all down" && /^No connection/.test(await page.textContent("#drawer .form-err")));
    down = false; await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy); await calm(page);
    check(P + "the third Save finds it", notesOf(A, "Zz all down") === 1 && (await said(page)) === "It was already saved.", notesOf(A, "Zz all down") + " " + (await said(page)));
    // a refusal is not a lost answer: no look first
    n = 0; st.on = (b) => (b.action === "add_note" && !n++ ? { answer: [409, { error: "Write the note first." }] } : null);
    await note(page, "Zz refused once"); await page.waitForSelector("#drawer .form-err"); const r = count(calls, "client"); await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy);
    check(P + "after a plain refusal Save writes at once", count(calls, "client") === r && notesOf(A, "Zz refused once") === 1);
    // cancelled after the lost answer, typed again
    n = 0; st.on = (b) => (b.action === "add_note" && !n++ ? { cut: "after" } : b.action === "client" && b.id === A && n === 1 && hush ? { cut: "before" } : null);
    let hush = false;
    await note(page, "Zz typed again"); await page.waitForSelector("#drawer .form-err");
    await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    await note(page, "Zz typed again"); await page.waitForFunction(() => !S.edit && !S.busy); await calm(page);
    check(P + "cancelled and typed again on the same page: still one", notesOf(A, "Zz typed again") === 1, String(notesOf(A, "Zz typed again")));
    await ctx.close();
  });
  await run("answers: leaving while Save looks first", async () => {
    const P = "answers, left while Save looks first: ";
    const { ctx, page, st, calls } = await open(browser);
    for (const [cut, want] of [["after", "Saved: " + A + "."], ["before", "Not saved for " + A + ": the client's page was closed first."]]) {
      await go(page, A);
      const g = gate(); let n = 0, m = 0;
      st.on = (b) => (b.action === "add_note" && !n++ ? { cut } : b.action === "client" && b.id === A && n && !m++ ? { hold: g.p } : null);
      const w = count(calls, "add_note");
      await note(page, "Zz left, " + cut); await page.waitForSelector("#drawer .form-err");
      const r = count(calls, "client");
      await page.click(SAVE); await sent(page, calls, "client", r + 1); await leave(page);
      const list = await at(page);
      g.open(); await calm(page);
      const t = (await stays(page)) || (await said(page));
      check(P + "lost " + cut + " it was stored: nothing more is written, and it is said", count(calls, "add_note") === w + 1 && t === want && same(list, await at(page)), t);
      if (await page.$("#toast-stay button")) await page.click("#toast-stay button");
    }
    await ctx.close();
  });

  // ------------------------------------------------------------ a quiet refresh older than a save (F7)
  await run("answers: a quiet refresh", async () => {
    const P = "answers, quiet refresh: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const g = gate(); let held = false;
    st.on = (b) => (b.action === "client" && !held ? (held = true, { hold: g.p }) : null);
    const r = count(calls, "client");
    await page.evaluate(() => { quietRefresh(); }); await sent(page, calls, "client", r + 1);
    await note(page, "Zz fresh note"); await page.waitForFunction(() => !S.edit && !S.busy);
    const shown = () => page.evaluate(() => document.querySelector("#drawer .timeline").textContent.includes("Zz fresh note"));
    check(P + "the note is shown after the save", await shown());
    g.open(); await calm(page);
    check(P + "an answer older than the save does not hide it", await shown());
    // asked for A, B open
    const g2 = gate(); let h2 = false;
    st.on = (b) => (b.action === "client" && b.id === A && !h2 ? (h2 = true, { hold: g2.p }) : null);
    await page.evaluate(() => { quietRefresh(); }); await sent(page, calls, "client", r + 2);
    await go(page, B); const b = await at(page); g2.open(); await calm(page);
    check(P + "an answer for A leaves B as it is", same(b, await at(page)));
    // the ordinary one
    st.on = null; mock.handle({ action: "add_note", id: B, note: "Zz from a colleague", token: mock.signIn("rep").token });
    await page.evaluate(() => quietRefresh()); await calm(page);
    check(P + "the ordinary refresh still brings what is new", (await page.textContent("#drawer .timeline")).includes("Zz from a colleague"));
    await ctx.close();
  });

  // ----------------------------------------------------------------------------------- F9
  await run("answers: Try again", async () => {
    const P = "answers, a client that did not open: ";
    for (const [size, opts] of [[DESK, {}], [PHONE, { touch: true }]]) {
      const { ctx, page, st, errors } = await open(browser, size, opts);
      let down = true; st.on = (b) => (b.action === "client" && down ? { cut: "before" } : null);
      await page.evaluate((i) => { openCard(i); }, A); await page.waitForSelector("#drawer .err-box");
      const s0 = await at(page);
      const again = page.locator('#drawer .drawer-body button:has-text("Try again")');
      check(P + size.width + ": Try again is there", (await again.count()) === 1);
      if (!(await again.count())) { await ctx.close(); continue; }
      await again.click(); await page.waitForSelector("#drawer .err-box");
      check(P + size.width + ": it fails again, and is offered again", (await again.count()) === 1);
      down = false; await again.click(); await drawerIdle(page);
      const s = await at(page);
      check(P + size.width + ": the client opens, the history is as long as before", s.card === A && s.len === s0.len && s.ov === "card" && s.hash === "#" + A && !(await page.$("#drawer .err-box")), JSON.stringify([s0, s]));
      await page.click("#card-back"); await page.waitForFunction(() => !S.cardId && !S.popping);
      check(P + size.width + ": Back leads to the list", !(await at(page)).hash && errors.length === 0, errors.join("; "));
      // it comes back by itself with the connection
      down = true; await page.evaluate((i) => { openCard(i); }, B); await page.waitForSelector("#drawer .err-box");
      down = false; await page.evaluate(() => { call("ping").catch(() => {}); }); await calm(page);
      check(P + size.width + ": with the connection back it opens by itself", !(await page.$("#drawer .err-box")) && (await page.$$("#drawer .card-tab")).length === 4);
      await ctx.close();
    }
  });
  await run("answers: Lock during a download", async () => {
    const P = "answers, Lock during a download: ";
    for (const how of ["ready", "refused"]) {
      const { ctx, page, st, calls, errors } = await open(browser);
      let files = 0; page.on("download", () => { files++; });
      const g = gate(); st.on = (b) => (b.action === "export" ? { hold: g.p, ...(how === "refused" ? { answer: REFUSED } : {}) } : null);
      await page.click('.toolbar [data-act="export"]'); await page.click("#expwrap button[type=submit]"); await sent(page, calls, "export");
      await page.evaluate(() => lockNow());
      check(P + how + ": the dialog goes at once", !(await page.$("#expwrap")) && (await page.evaluate(() => !S.exp)));
      g.open(); await page.waitForTimeout(500);
      check(P + how + ": no file is saved after it, no errors", files === 0 && !(await page.$("#expwrap")) && errors.length === 0, files + " " + errors.join("; "));
      await ctx.close();
    }
  });
  await run("answers: the Catalogue link's right", async () => {
    const P = "answers, the Catalogue link: ";
    for (const [tools, links, tickets] of [[{ crm: true, crm_edit: true, registry: true, catalogue: true }, 2, 1], [{ crm: true, crm_edit: true, registry: true, catalogue: false }, 0, 1], [{ crm: true, registry: false, catalogue: false }, 0, 0]]) {
      const ctx = await browser.newContext({ viewport: DESK, locale: "en-GB" }), page = await ctx.newPage(), exp = new Date(Date.now() + 8 * 3600e3).toISOString();
      await ctx.addInitScript(([t, tl, e]) => { localStorage.setItem("delardi_session", JSON.stringify({ token: t, name: "Tester", expires_at: e, tools: tl })); }, [mock.signIn("demo").token, tools, exp]);
      await ctx.route(/.*/, (r) => r.abort());
      await ctx.route(PAGE_URL + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: BUILT }));
      await ctx.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 200, headers: H, body: "ok" });
        const body = JSON.parse(route.request().postData() || "{}");
        const [status, data] = route.request().url().endsWith("hub-api") ? [200, { ok: true, allowed: true, name: "Tester", expires_at: exp, tools }] : mock.handle(body);
        return route.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(data) });
      });
      await page.goto(PAGE_URL + "?season=off"); await settled(page);
      await go(page, "DLD-0001"); await cardTab(page, "purchases"); await page.waitForSelector("#drawer .lines li");
      const n = [(await page.$$("#drawer .cat-link")).length, (await page.$$("#drawer .ticket-link")).length, (await page.$$("#drawer .lines li")).length, (await page.$$("#drawer .line-acts:empty")).length];
      check(P + "catalogue " + tools.catalogue + ", registry " + tools.registry, same(n, [links, tickets, 3, 0]), n.join());
      await ctx.close();
    }
  });

  // ------------------------------------------------------------------------------ the review of A2 (6.5a, A4)
  const token = () => mock.signIn("demo").token;
  const personal = (id) => mock.handle({ action: "client", id, token: token() })[1].personal || {};
  const lose = (st, action, cut) => { let n = 0; st.on = (b) => (b.action === action && !n++ ? { cut } : null); };
  const errAt = (page) => page.waitForSelector("#drawer .form-err");
  const idle = (page) => page.waitForFunction(() => !S.busy && !S.popping);
  await run("answers: an identical entry from another device", async () => {
    const P = "answers, the same from another device before the form was opened: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const on = await page.evaluate(() => todayIso()), mine = () => mock.CONTACTS.filter((x) => x.client_id === A && x.contacted_on === on && x.channel === "email").length;
    mock.handle({ action: "contact_add", id: A, on, channel: "email", by: "me", note: null, token: token() });
    lose(st, "contact_add", "before");
    await contact(page, "", "email"); await errAt(page); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "a contact: the second one is written", mine() === 2 && (await said(page)) === "Contact logged.", mine() + " " + (await said(page)));
    mock.handle({ action: "add_note", id: A, note: "Zz no answer", token: token() });
    lose(st, "add_note", "before");
    await note(page, "Zz no answer"); await errAt(page); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "a note: the second one is written", notesOf(A, "Zz no answer") === 2 && (await said(page)) === "Saved.", notesOf(A, "Zz no answer") + " " + (await said(page)));
    // the read at the form's opening failed: the page cannot tell, so it asks
    mock.handle({ action: "add_note", id: A, note: "Zz unread", token: token() });
    let n = 0, m = 0; st.on = (b) => (b.action === "client" && !m++ ? { cut: "before" } : b.action === "add_note" && !n++ ? { cut: "before" } : null);
    await note(page, "Zz unread"); await errAt(page); await page.click(SAVE); await page.waitForSelector(".kit-confirm", { timeout: 1500 }).catch(() => {});
    const q = await page.evaluate(() => (document.querySelector(".kit-confirm") || {}).textContent || "");
    check(P + "not known whether it is older: asked, nothing claimed", /The same note is there already\. Save yours too\?/.test(q) && /Tester/.test(q) && notesOf(A, "Zz unread") === 1, q);
    if (q) { await page.goBack(); await calm(page);
      check(P + "Back waits for the answer", !!(await page.$(".kit-confirm")) && (await at(page)).edit === "note");
      await yes(page); await idle(page); await calm(page); }
    check(P + "Save both: both are there", notesOf(A, "Zz unread") === 2 && !(await at(page)).edit && (await at(page)).ov === "card", String(notesOf(A, "Zz unread")));
    await ctx.close();
  });
  await run("answers: a login under a name the page does not know", async () => {
    const P = "answers, the author's name is not known: ";
    const { ctx, page, st } = await open(browser);
    st.map = (t) => t.replace(/"(actor|logged_by|by)":"Tester"/g, '"$1":"Sales rep 9"');
    await go(page, A);
    lose(st, "add_note", "after");
    await note(page, "Zz label"); await errAt(page); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "a note with the same words is this one", notesOf(A, "Zz label") === 1 && (await said(page)) === "It was already saved.", notesOf(A, "Zz label") + " " + (await said(page)));
    lose(st, "contact_add", "after");
    await contact(page, "Zz label call"); await errAt(page); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "a contact with the same words too", contactsOf(A, "Zz label call") === 1 && (await said(page)) === "It was already saved.", contactsOf(A, "Zz label call") + " " + (await said(page)));
    const bare = () => mock.CONTACTS.filter((x) => x.client_id === A && x.channel === "other" && !x.note).length;
    for (const [press, n, words] of [["cancel", 1, "Nothing was added."], ["ok", 3, "Contact logged."]]) {
      lose(st, "contact_add", "after");
      await contact(page, "", "other"); await errAt(page); await page.click(SAVE); await page.waitForSelector(".kit-confirm", { timeout: 1500 }).catch(() => {});
      const q = norm(await page.evaluate(() => (document.querySelector(".kit-confirm") || {}).textContent || ""));
      check(P + "a contact without words is asked about, by " + press, /The same contact is there already\. Save yours too\?/.test(q) && /Sales rep 9/.test(q) && /Keep one ?Save both/.test(q), q);
      if (q) { if (press === "ok") await yes(page); else await page.click(".kit-confirm [data-kit-cancel]"); }
      await idle(page); await calm(page);
      check(P + "and " + press + " does what it says", bare() === n && (await said(page)) === words && !(await at(page)).edit, bare() + " " + (await said(page)));
    }
    await ctx.close();
  });
  await run("answers: an action beside an unsure form", async () => {
    const P = "answers, a lost note, then a removal beside it: ";
    mock.CONTACTS.push({ id: 7002, client_id: A, contacted_on: "2026-12-20", by: "Tester", channel: "call", note: "Zz beside", logged_by: "Tester", can_remove: true });
    const { ctx, page, st } = await open(browser);
    await go(page, A);
    lose(st, "add_note", "after");
    await note(page, "Zz beside it"); await errAt(page);
    const had = mock.CONTACTS.length;
    await page.click('#drawer [data-act="ct-remove"]'); await yes(page); await idle(page); await calm(page);
    check(P + "the note's form and text stay", (await page.inputValue("#note-text")) === "Zz beside it" && mock.CONTACTS.length === had - 1);
    await page.click(SAVE); await idle(page); await calm(page);
    check(P + "Save again still looks first: one note", notesOf(A, "Zz beside it") === 1 && (await said(page)) === "It was already saved.", notesOf(A, "Zz beside it") + " " + (await said(page)));
    // an older quiet read, landing after the loss, does not settle it either (8)
    const g = gate(), s = gate(); let k = 0, m = 0;
    st.on = (b) => (b.action === "client" && !k++ ? { hold: g.p } : b.action === "add_note" && !m++ ? (mock.handle(b), { hold: s.p, answer: [500, { error: "Zz server." }] }) : null);
    await page.evaluate(() => { quietRefresh(); }); await page.waitForTimeout(60);
    // as if the read at the form's opening had not come: only the older one lands
    await page.evaluate(() => { window.__rc = refreshCard; refreshCard = () => {}; });
    await page.click("#drawer .add-note"); await page.evaluate(() => { refreshCard = window.__rc; });
    await page.fill("#note-text", "Zz older read"); await page.click(SAVE); await page.waitForTimeout(60);
    await page.goBack(); await yes(page); s.open(); await calm(page); g.open(); await calm(page);
    await note(page, "Zz older read"); await page.waitForSelector(".kit-confirm", { timeout: 1500 }).catch(() => {});
    check(P + "an older read does not settle a lost save: it is looked for", notesOf(A, "Zz older read") === 1 && !!(await page.$(".kit-confirm")), String(notesOf(A, "Zz older read")));
    if (await page.$(".kit-confirm")) await page.click(".kit-confirm [data-kit-cancel]");
    await idle(page);
    // the connection comes back, the page is read again: words typed again are the same note, a second call is a second call
    const calls = () => mock.CONTACTS.filter((x) => x.client_id === A && x.channel === "whatsapp" && !x.note).length, before = calls();
    for (const [action, fill] of [["add_note", (p) => note(p, "Zz back online")], ["contact_add", (p) => contact(p, "", "whatsapp")]]) {
      lose(st, action, "after");
      await fill(page); await errAt(page); await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
      await page.evaluate(() => call("ping").catch(() => {})); await calm(page);
      await fill(page); await idle(page); await calm(page);
    }
    check(P + "back online: the same words are one note, a second call is logged", notesOf(A, "Zz back online") === 1 && calls() === before + 2, notesOf(A, "Zz back online") + " " + (calls() - before));
    await ctx.close();
  });
  await run("answers: a changed text after a lost save", async () => {
    const P = "answers, lost, then changed: ";
    const { ctx, page, st } = await open(browser);
    await go(page, A);
    lose(st, "add_note", "after");
    await note(page, "Zz will visit"); await errAt(page); await page.fill("#note-text", "Zz will visit on Saturday"); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "both are there and it is said", notesOf(A, "Zz will visit") === 1 && notesOf(A, "Zz will visit on Saturday") === 1 && (await said(page)) === "Saved." && (await stays(page)) === "Your earlier version was saved too.", (await said(page)) + " / " + (await stays(page)));
    if (await page.$("#toast-stay button")) await page.click("#toast-stay button");
    lose(st, "add_note", "before");
    await note(page, "Zz never came"); await errAt(page); await page.fill("#note-text", "Zz never came, changed"); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "the first never arrived: nothing is said about it", notesOf(A, "Zz never came") === 0 && notesOf(A, "Zz never came, changed") === 1 && !(await page.$("#toast-stay")));
    await ctx.close();
  });
  for (const [size, opts] of [[DESK, {}], [PHONE, { touch: true }]]) await run("answers: the note's tab left during its save " + size.width, async () => {
    const P = "answers, another tab during the note's save, " + size.width + ": ";
    const { ctx, page, st, calls } = await open(browser, size, opts);
    for (const [how, words] of [["refused", "Not saved for " + A + ": Zz refused."], ["lost", "No answer for " + A + ": it may or may not be saved. Check the client's page."]]) {
      await go(page, A); await cardTab(page, "overview");
      const g = gate(), n = count(calls, "add_note");
      let k = 0; st.on = (b) => (b.action === "add_note" && !k++ ? { hold: g.p, ...(how === "lost" ? { cut: "after" } : { answer: [409, { error: "Zz refused." }] }) } : null);
      await note(page, "Zz tab " + how + size.width); await sent(page, calls, "add_note", n + 1);
      await page.evaluate(() => setCardTab("purchases")); await page.waitForSelector("#drawer .card-tab[data-tab=purchases][aria-selected=true]");
      g.open(); await calm(page);
      const shown = !!(await page.$("#drawer form.editor")), line = await stays(page);         // a phone's panel lies over every tab
      check(P + how + ": it is seen", shown ? await page.isVisible("#drawer .form-err") : line === words, line);
      if (!shown) await page.evaluate(() => setCardTab("overview"));
      check(P + how + ": the form with its text is there on its tab, with what was wrong", (await page.inputValue("#note-text")) === "Zz tab " + how + size.width && !!(await page.$("#drawer .form-err")));
      await page.click(SAVE); await idle(page); await calm(page);
      check(P + how + ": saved once, and the line about it goes", notesOf(A, "Zz tab " + how + size.width) === 1 && !(await page.$("#toast-stay")), await stays(page));
    }
    await ctx.close();
  });
  // a form written whole, opened from what the page knew before an earlier save was answered (5)
  await run("answers: a form older than a save", async () => {
    const id = "DLD-0001";
    const group = (k) => async (page) => { await cardTab(page, "overview"); await page.click(`#drawer [data-act="edit-${k}"]`); };
    const contactEdit = async (page) => { await cardTab(page, "overview"); if (!(await page.$("#ov-more"))) await page.click("#drawer .ov-more-btn"); await page.click("#drawer .contact-sec .aside-btn"); };
    const G = { prefs: [group("prefs"), "#pp-fav", "#pp-note", () => { const p = personal(id); return [p.fav_brands, p.prefs_note]; }],
      sizes: [group("sizes"), "#ps-wrist", "#ps-note", () => { const p = personal(id); return [String(p.wrist_cm), p.sizes_note]; }] };
    for (const [name, [form, one, two, now]] of Object.entries(G)) for (const when of ["answered while it is open", "not answered when Save is pressed"]) {
      const P = "answers, " + name + " opened before an earlier save, " + when + ": ";
      const { ctx, page, st, calls, errors } = await open(browser);
      const v1 = name === "sizes" ? (when[0] === "a" ? "17.5" : "18.5") : "Zz first " + when.length, v2 = "Zz second " + when.length;
      await go(page, id); await form(page); await page.fill(one, v1);
      const g = gate(); let k = 0; st.on = (b) => (b.action === "personal_set" && !k++ ? { late: g.p } : null);
      await page.click(SAVE); await sent(page, calls, "personal_set"); await leave(page); await go(page, id); await form(page);
      await page.fill(two, v2.slice(0, 5)); await page.evaluate((s) => { document.querySelector(s).setSelectionRange(3, 3); }, two);
      if (when[0] === "a") {
        g.open(); await calm(page);
        const s = await page.evaluate(([a, b]) => ({ one: document.querySelector(a).value, two: document.querySelector(b).value, at: document.activeElement.id, c: document.activeElement.selectionStart }), [one, two]);
        check(P + "the untouched field takes the new value, the typed one and the cursor stay", s.one === v1 && s.two === v2.slice(0, 5) && "#" + s.at === two && s.c === 3, JSON.stringify(s));
        await page.fill(two, v2); await page.click(SAVE);
      } else {
        await page.fill(two, v2); await page.click(SAVE); await calm(page);
        check(P + "it waits for the earlier one", count(calls, "personal_set") === 1 && (await at(page)).busy, String(count(calls, "personal_set")));
        g.open(); await idle(page); await calm(page);
        // the earlier value was not on screen when Save was pressed: it is shown first (A6)
        check(P + "the earlier value is shown before anything is sent", count(calls, "personal_set") === 1 && (await page.inputValue(one)) === v1 && (await page.inputValue(two)) === v2
          && norm(await page.textContent("#drawer .form-err")) === "Not saved yet: the record has changed meanwhile. Check it and save again.", String(count(calls, "personal_set")));
        await page.click(SAVE);
      }
      await idle(page); await calm(page);
      check(P + "both are on the record", same(now(), [v1, v2]) && !(await at(page)).edit, JSON.stringify(now()));
      check(P + "no console errors", errors.length === 0, errors.join("; "));
      await ctx.close();
    }
    // the answer was lost, the form left: the record is read before the group is written again
    {
      const P = "answers, preferences after a lost save: ";
      const { ctx, page, st } = await open(browser);
      await go(page, id); await G.prefs[0](page); await page.fill("#pp-fav", "Zz lost brand");
      lose(st, "personal_set", "after");
      await page.click(SAVE); await errAt(page); await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
      await G.prefs[0](page); await page.fill("#pp-note", "Zz after the loss"); await page.click(SAVE); await idle(page); await calm(page);
      check(P + "the lost one is not put back", same(G.prefs[3](), ["Zz lost brand", "Zz after the loss"]), JSON.stringify(G.prefs[3]()));
      lose(st, "personal_set", "after");
      await group("about")(page); await page.fill("#pt-text", "Zz about, once"); await page.click(SAVE); await errAt(page);
      await page.click(SAVE); await idle(page); await calm(page);
      check(P + "Save again on the same text: It was already saved.", (await said(page)) === "It was already saved." && !(await at(page)).edit, await said(page));
      lose(st, "personal_set", "after");
      await group("about")(page); await page.fill("#pt-text", "Zz about, twice"); await page.click(SAVE); await errAt(page);
      await page.fill("#pt-text", "Zz about, three"); await page.click(SAVE); await idle(page); await calm(page);
      check(P + "the person's own earlier try is no clash", personal(id).about === "Zz about, three" && !(await at(page)).edit, JSON.stringify([personal(id).about, await at(page)]));
      await ctx.close();
    }
    // the same field changed underneath: said in the form, and not written over without a second Save
    for (const ru of [false, true]) {
      const P = "answers, the same field changed underneath" + (ru ? " RU" : "") + ": ";
      const { ctx, page, st, calls } = await open(browser);
      if (ru) await page.evaluate(() => setLang("ru"));
      await go(page, id); await group("about")(page); await page.fill("#pt-text", "Zz theirs" + ru);
      const g = gate(); let k = 0; st.on = (b) => (b.action === "personal_set" && !k++ ? { late: g.p } : null);
      await page.click(SAVE); await sent(page, calls, "personal_set"); await leave(page); await go(page, id);
      await group("about")(page); await page.fill("#pt-text", "Zz mine" + ru); await page.click(SAVE); await calm(page); g.open(); await idle(page); await calm(page);
      const t = norm(await page.textContent("#drawer form.editor .form-under").catch(() => "")), e = norm(await page.textContent("#drawer .form-err").catch(() => ""));
      check(P + "said in the form, nothing written over", personal(id).about === "Zz theirs" + ru && (await page.inputValue("#pt-text")) === "Zz mine" + ru
        && t === (ru ? "О клиенте: тем временем изменено, сейчас «Zz theirstrue». При сохранении останется ваше." : "About the client: changed meanwhile, now “Zz theirsfalse”. Yours replaces it when you save.")
        && e === (ru ? "Ещё не сохранено: запись тем временем изменилась. Проверьте и сохраните ещё раз." : "Not saved yet: the record has changed meanwhile. Check it and save again."), t + " / " + e);
      await page.click(SAVE); await idle(page); await calm(page);
      check(P + "the second Save writes it", personal(id).about === "Zz mine" + ru && !(await at(page)).edit);
      await ctx.close();
    }
    // every field of every such form, changed here and there: each is named with what is on the record now
    {
      const P = "answers, every field changed on both sides: ";
      const { ctx, page, errors } = await open(browser);
      const theirs = mock.signIn("rep").token, keep = JSON.parse(JSON.stringify([personal(id), mock.record(id)]));
      const under = () => page.$$eval("#drawer .form-under p", (ns) => ns.map((n) => n.textContent.replace(": changed meanwhile, now “", "=").replace("”. Yours replaces it when you save.", "")).join("|"));
      await go(page, id); await contactEdit(page); await page.click("#dnc"); await page.fill("#contact-note", "Zz a"); await page.fill("#referred-by", "Zz b");
      Object.assign(mock.record(id), { do_not_contact: false, contact_note: "Zz c", referred_by: "Zz d" }); await page.evaluate(() => quietRefresh()); await calm(page);
      check(P + "contact preferences", (await under()) === "Contact note=Zz c|Referred by=Zz d", await under());
      await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
      for (const [k, spoil, values, want] of [
        ["sizes", async () => { await page.click(".qchip.ring:nth-child(2)"); await page.fill("#ps-wrist", "14"); await page.selectOption("#ps-neck", "60"); await page.fill("#ps-note", "Zz a"); }, { ring_sizes: [15, 15.5], wrist_cm: 13.5, necklace_cm: 50, note: "Zz b" }, "Ring size=15 · 15.5|Wrist, cm=13.5|Necklace length=50|Note=Zz b"],
        ["prefs", async () => { for (const [n, v] of [["metal", "platinum"], ["stone", "pearls"], ["style", "statement"]]) await page.click(`input[name="pp-${n}"][value="${v}"]`); for (const f of ["fav", "dis", "note"]) await page.fill("#pp-" + f, "Zz a"); },
          { metals: ["steel"], stones: ["no_stones"], styles: [], fav_brands: "Zz b", dislikes: "Zz c", note: "Zz d" }, "Metal=Steel|Stones=No stones|Style=—|Favourite brands and collections=Zz b|Dislikes=Zz c|Note=Zz d"],
        ["address", () => page.fill("#pt-text", "Zz a"), { address: "Zz b" }, "Address=Zz b"]]) {
        await cardTab(page, "overview"); await page.click(`#drawer [data-act="edit-${k}"]`); await spoil();
        mock.handle({ action: "personal_set", id, group: k, values, token: theirs }); await page.evaluate(() => quietRefresh()); await calm(page);
        check(P + k, (await under()) === want && !!(await page.$("#drawer form.editor")), await under());
        await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
      }
      for (const [k, fill, value, want] of [["name", () => page.fill("#fe-other", "Zz Mine"), "Zz Theirs", "Name=Zz Theirs"], ["gender", () => page.selectOption("#fe-other", ""), keep[1].gender_colibri === "M" ? "F" : "M", "Gender=" + (keep[1].gender_colibri === "M" ? "Female" : "Male")], ["dob", () => page.fill("#fe-other", "01.01.1990"), "1981-02-03", "Date of birth=03.02.1981"]]) {
        await cardTab(page, "cleanup"); await page.click(`#drawer button[data-field="${k}"]`); await fill();
        mock.handle({ action: "resolve_field", id, field: k, source: "value", value, basis: "client", token: theirs }); await page.evaluate(() => quietRefresh()); await calm(page);
        check(P + k, (await under()) === want, await under());
        await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
      }
      check(P + "no console errors", errors.length === 0, errors.join("; "));
      Object.assign(personal(id), keep[0]); Object.assign(mock.record(id), keep[1]);
      for (const k of ["name_confirmed", "gender_confirmed", "dob_confirmed"]) if (!(k in keep[1])) delete mock.record(id)[k];
      await ctx.close();
    }
    // the other forms with loaded values, by a colleague's change that the page reads while the form is open
    const P = "answers, a colleague's change under an open form: ";
    const { ctx, page } = await open(browser);
    const theirs = mock.signIn("rep").token, rec = () => mock.handle({ action: "client", id, token: token() })[1].client;
    await go(page, id); const was = { ...rec() };
    await contactEdit(page); await page.fill("#referred-by", "Zz mine");
    Object.assign(mock.record(id), { contact_note: "Zz after six" }); await page.evaluate(() => quietRefresh()); await calm(page);
    check(P + "contact preferences: the note is taken, what was typed stays", (await page.inputValue("#contact-note")) === "Zz after six" && (await page.inputValue("#referred-by")) === "Zz mine");
    await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    Object.assign(mock.record(id), { contact_note: was.contact_note });
    for (const [field, value, shown] of [["name", "Zz Their Name", "Zz Their Name"], ["dob", "1980-02-03", "03.02.1980"]]) {
      await cardTab(page, "cleanup"); await page.click(`#drawer button[data-field="${field}"]`); await page.check('input[name="fe-basis"][value="client"]');
      mock.handle({ action: "resolve_field", id, field, source: "value", value, basis: "client", token: theirs }); await page.evaluate(() => quietRefresh()); await calm(page);
      const s = await page.evaluate(() => ({ v: document.querySelector("#fe-other").value, b: document.querySelector('input[name="fe-basis"][value="client"]').checked, e: S.edit.value }));
      check(P + field + ": the untouched value is the new one, how it is known is to be said again", s.v === shown && !s.b && s.e === value, JSON.stringify(s));
      await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    }
    Object.assign(mock.record(id), { name_confirmed: was.name_confirmed, dob_confirmed: was.dob_confirmed, name_flag: was.name_flag, dob_flag: was.dob_flag });
    await ctx.close();
  });
  for (const [size, opts] of [[DESK, {}], [PHONE, { touch: true }]]) await run("answers: typing during a save " + size.width, async () => {
    const P = "answers, typing during a save, " + size.width + ": ";
    const { ctx, page, st, calls } = await open(browser, size, opts);
    await go(page, A); const g = gate(); let k = 0;
    st.on = (b) => (b.action === "contact_add" && !k++ ? { hold: g.p, answer: [409, { error: "Zz refused." }] } : null);
    await page.click(size.width < 721 ? "#drawer .drawer-foot .log-contact" : "#drawer .log-contact"); await page.check('input[name=ct-ch][value="call"]'); await page.fill("#ct-note", "Zz typed");
    const look = () => page.evaluate(() => { const c = getComputedStyle(document.querySelector("#ct-note")); return [c.color, c.opacity, c.backgroundColor].join(); }), before = await look();
    await page.evaluate(() => document.querySelector("#ct-note").setSelectionRange(2, 2)); await page.keyboard.press("Enter"); await sent(page, calls, "contact_add");
    await page.click("#ct-note", { force: true, timeout: 500 }).catch(() => {}); await page.keyboard.type(" and more"); await page.click('input[name=ct-ch][value="visit"]', { force: true, timeout: 500 }).catch(() => {});
    check(P + "the fields take nothing and look as before", (await page.inputValue("#ct-note")) === "Zz typed" && (await page.isChecked('input[name=ct-ch][value="call"]')) && (await look()) === before, (await page.inputValue("#ct-note")) + " " + (await look()));
    g.open(); await errAt(page); await calm(page);
    const s = await page.evaluate(() => ({ id: document.activeElement.id, c: document.activeElement.selectionStart }));
    check(P + "refused: the cursor is back where it was", s.id === "ct-note" && s.c === 2, JSON.stringify(s));
    await page.keyboard.type("!"); check(P + "and it types again", (await page.inputValue("#ct-note")) === "Zz! typed", await page.inputValue("#ct-note"));
    await page.click(SAVE); await idle(page); check(P + "saved as it stands", contactsOf(A, "Zz! typed") >= 1);
    await ctx.close();
  });
  await run("answers: the question open over a save", async () => {
    const P = "answers, Leave without saving? open over a save: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    const start = async (text, extra) => { const g = gate(); let k = 0; st.on = (b) => (b.action === "add_note" && !k++ ? { hold: g.p, ...extra } : null); const n = count(calls, "add_note"); await note(page, text); await sent(page, calls, "add_note", n + 1); await page.click("#card-back"); await page.waitForSelector(".kit-confirm"); return g; };
    let g = await start("Zz saved under it", {}); g.open(); await calm(page);
    let s = await at(page);
    check(P + "saved: the question closes by itself, the client stays", !(await page.$(".kit-confirm")) && s.id === A && !s.edit && s.ov === "card" && (await said(page)) === "Saved.", JSON.stringify(s));
    g = await start("Zz refused under it", { answer: [409, { error: "Zz refused." }] }); g.open(); await calm(page);
    check(P + "refused: the question stays and the refusal is seen", !!(await page.$(".kit-confirm")) && (await page.textContent("#toast-stay p").catch(() => "")) === "Not saved for " + A + ": Zz refused.");
    await page.click(".kit-confirm [data-kit-cancel]"); await calm(page);
    s = await page.evaluate(() => ({ v: (document.querySelector("#note-text") || {}).value, e: !!document.querySelector("#drawer .form-err") }));
    check(P + "Stay: the form, its text and what was wrong are there", s.v === "Zz refused under it" && s.e, JSON.stringify(s));
    if (await page.$("#toast-stay button")) await page.click("#toast-stay button");
    // only the form is left while Save looks first: the reason says so (11)
    await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping);
    let k = 0, m = 0; const h = gate(); st.on = (b) => (b.action === "add_note" && !k++ ? { cut: "before" } : b.action === "client" && k && !m++ ? { hold: h.p } : null);
    await note(page, "Zz only the form"); await errAt(page); await page.click(SAVE); await page.waitForTimeout(80); await page.goBack(); await yes(page); h.open(); await calm(page);
    check(P + "only the form was left: the right reason", (await stays(page)) === "Not saved for " + A + ": the form was closed first.", await stays(page));
    await ctx.close();
  });
  for (const [w, h, touch] of [[360, 640, true], [390, 844, true], [768, 1024, true], [1280, 800, false]]) await run("answers: lines that stay " + w, async () => {
    const P = "answers, lines that stay, " + w + ": ";
    const { ctx, page, st } = await open(browser, { width: w, height: h }, touch ? { touch: true } : {});
    await page.evaluate(() => setLang("ru")); await go(page, A);
    st.on = (b) => (b.action === "telegram_reject" ? { answer: [409, { error: "Zz." }] } : null);
    for (let i = 0; i < 3; i++) { await page.evaluate(() => act("telegram_reject", { chat: 1 }, "x")); await page.waitForFunction(() => !S.busy); }
    check(P + "the same line is there once", (await page.$$("#toast-stay p")).length === 1, String((await page.$$("#toast-stay p")).length));
    await page.evaluate(() => { for (const id of ["DLD-0003", "DLD-0004", "DLD-0005"]) toastStay(notSaved(id, Object.assign(new Error(tr("This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.")), { status: 409 }))); toast("Zz passing"); }); await calm(page);
    const r = await page.evaluate(() => { const b = (s) => { const n = document.querySelector(s); if (!n) return null; const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
      return { stay: b("#toast-stay"), back: b("#card-back"), bar: b("#drawer .drawer-foot"), toast: b("#toast"), w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth }; });
    const off = (a, b) => !b || a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3];
    check(P + "in sight, over neither Back nor the bar nor the passing message", r.stay[0] >= 0 && r.stay[2] <= r.w && r.stay[3] <= r.h && r.sw <= r.w + 1 && off(r.stay, r.back) && off(r.stay, r.bar) && off(r.stay, r.toast), JSON.stringify(r));
    await ctx.close();
  });
  // ------------------------------------------- what is sent is what was on screen (the whole-branch review, A6)
  const CHANGED = { en: "Not saved yet: the record has changed meanwhile. Check it and save again.", ru: "Ещё не сохранено: запись тем временем изменилась. Проверьте и сохраните ещё раз." };
  const errText = async (page) => norm(await page.textContent("#drawer .form-err").catch(() => ""));
  const underText = async (page) => norm(await page.textContent("#drawer .form-under").catch(() => ""));
  const cancel = async (page) => { await page.click("#drawer form.editor .btn.subtle"); await page.waitForFunction(() => !S.edit && !S.popping); };
  const pay = (calls, action) => calls.filter((c) => c.action === action).map(({ token: t, action: a, ...r }) => r);
  // the record as it stands, put back at the end: fn gets it to change
  const keeping = async (id, fn) => {
    const r = mock.record(id), was = JSON.parse(JSON.stringify(r));
    try { await fn(r); } finally { for (const k of Object.keys(r)) if (!(k in was)) delete r[k]; Object.assign(r, was); }
  };
  // [field, what the colleague changed, fill the form, what the form shows of it, the words, what a second Save sends]
  const FIELDS = [
    ["name", { name_confirmed: "Zz Другое Имя" }, null, async (p) => (await p.inputValue("#fe-other")) === "Zz Другое Имя", "Name: changed meanwhile, now “Zz Другое Имя”.", { value: "Zz Другое Имя" }],
    ["name", { name_confirmed: "Zz Другое Имя" }, (p) => p.fill("#fe-other", "Zz Mine"), async (p) => (await p.inputValue("#fe-other")) === "Zz Mine", "Name: changed meanwhile, now “Zz Другое Имя”. Yours replaces it when you save.", { value: "Zz Mine" }],
    ["gender", { gender_confirmed: "F" }, null, async (p) => (await p.inputValue("#fe-other")) === "F", "Gender: changed meanwhile, now “Female”.", { value: "F" }],
    ["dob", { dob_confirmed: "1980-02-03" }, null, async (p) => (await p.inputValue("#fe-other")) === "03.02.1980", "Date of birth: changed meanwhile, now “03.02.1980”.", { value: "1980-02-03" }],
    ["phone", { phone_colibri: "+998907654321" }, (p) => p.check('input[name="fe-src"][value="colibri"]'), async (p) => /90 765 43 21/.test(await p.textContent("#drawer form.editor fieldset")), "Colibri: changed meanwhile, now “+998 90 765 43 21”.", { source: "colibri" }],
    ["phone", { phone_confirmed: "+998907654322" }, async (p) => { await p.check('input[name="fe-src"][value="value"]'); await p.fill("#fe-other", "+998 90 111 22 33"); }, async (p) => (await p.inputValue("#fe-other")) === "+998 90 111 22 33", "Phone: changed meanwhile, now “+998 90 765 43 22”. Yours replaces it when you save.", { source: "value", value: "+998 90 111 22 33" }],
  ];
  for (const how of ["by a quiet refresh", "found on Save"]) await run("answers: shown, a field moved " + how, async () => {
    const { ctx, page, st, calls, errors } = await open(browser);
    await go(page, A); await cardTab(page, "cleanup");
    for (const [field, change, fill, shows, words, second] of FIELDS) await keeping(A, async (rec) => {
      if (field === "gender") rec.gender_confirmed = "M";
      await page.evaluate(() => refreshCard()); await calm(page);
      const P = "answers, " + field + (fill ? ", filled in" : "") + ", moved " + how + ": ", n = count(calls, "resolve_field");
      const basis = () => page.$$eval("input[name=fe-basis]:checked", (x) => x.length);
      // found on Save: the reading at the form's opening is still under way when Save is pressed
      const g = gate(); let k = 0;
      if (how === "found on Save") st.on = (b) => (b.action === "client" && !k++ ? { late: g.p } : null);
      await page.click(`#drawer button[data-field="${field}"]`); await calm(page);
      if (fill) await fill(page);
      await page.check('input[name="fe-basis"][value="client"]');
      Object.assign(rec, change);
      if (how === "found on Save") { await page.click(SAVE); await calm(page); g.open(); } else await page.evaluate(() => quietRefresh());
      await calm(page); await idle(page); st.on = null;
      check(P + "nothing is sent, the new value is there, how it is known is to be said again", count(calls, "resolve_field") === n && (await shows(page)) && !(await basis()), JSON.stringify([pay(calls, "resolve_field").slice(n), await basis()]));
      check(P + "the form says so", (await underText(page)) === words && (await errText(page)) === (how === "found on Save" ? CHANGED.en : ""), (await underText(page)) + " / " + (await errText(page)));
      await page.click(SAVE); await calm(page);
      check(P + "Save asks how it is known", count(calls, "resolve_field") === n && (await errText(page)) === "Say how you know.", await errText(page));
      await page.check('input[name="fe-basis"][value="delardi"]'); await page.click(SAVE); await idle(page); await calm(page);
      const last = pay(calls, "resolve_field").pop() || {};
      check(P + "then what is on screen is sent", count(calls, "resolve_field") === n + 1 && last.basis === "delardi" && Object.entries(second).every(([a, b]) => last[a] === b), JSON.stringify(last));
      if (await page.$("#drawer form.editor")) await cancel(page);
    });
    check("answers, a field moved " + how + ": no console errors", errors.length === 0, errors.join("; "));
    await ctx.close();
  });
  await run("answers: shown, a lost name", async () => keeping(A, async () => {
    const P = "answers, a name whose save had no answer: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A); await cardTab(page, "cleanup"); await page.click("[data-field=name]"); await page.fill("#fe-other", "Zz Typo Nmae"); await page.check("input[name=fe-basis][value=delardi]");
    // its answer is lost, and so is the reading when the form is opened again: the old name is on screen
    let k = 0, m = 0; st.on = (b) => (b.action === "resolve_field" && !k++ ? { cut: "after" } : b.action === "client" && k && !m++ ? { cut: "before" } : null);
    await page.click(SAVE); await errAt(page); await cancel(page);
    await page.click("[data-field=name]"); await calm(page); const old = await page.inputValue("#fe-other");
    await page.check("input[name=fe-basis][value=client]"); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "the other name is not confirmed unseen", old !== "Zz Typo Nmae" && count(calls, "resolve_field") === 1 && (await errText(page)) === CHANGED.en && (await page.inputValue("#fe-other")) === "Zz Typo Nmae", JSON.stringify(pay(calls, "resolve_field")));
    await ctx.close();
  }));
  // the wait for an earlier save: the form left meanwhile, or no answer at all
  await run("answers: shown, a form left during the wait", async () => {
    const id = "DLD-0001", about = (page) => page.click('#drawer [data-act="edit-about"]');
    for (const earlier of ["saved", "refused", "lost"]) for (const way of ["to the list", "the form only"]) {
      const P = "answers, left during the wait (" + way + "), the earlier save " + earlier + ": ";
      const { ctx, page, st, calls } = await open(browser);
      await go(page, id); const g = gate(); let k = 0;
      const answer = { saved: {}, refused: { answer: [400, { error: "Write the note." }] }, lost: { answer: [500, { error: "Zz server." }] } }[earlier];
      st.on = (b) => (b.action === "add_note" && !k++ ? { late: g.p, ...answer } : null);
      await note(page, "Zz earlier " + earlier + way); await sent(page, calls, "add_note"); await leave(page); await go(page, id);
      await about(page); await page.fill("#pt-text", "Zz unwanted"); await page.click(SAVE); await calm(page);
      if (way === "to the list") { await page.click("#card-back"); await yes(page); await page.waitForFunction(() => !S.cardId); }
      else { await page.goBack(); await yes(page); await page.waitForFunction(() => !S.edit && !S.popping); }
      g.open(); await calm(page); await calm(page);
      check(P + "what was left is not sent", count(calls, "personal_set") === 0 && personal(id).about !== "Zz unwanted", JSON.stringify(pay(calls, "personal_set")));
      check(P + "and it is said", (await stays(page)).includes("Not saved for " + id + ": " + (way === "to the list" ? "the client's page was closed first." : "the form was closed first.")), await stays(page));
      await ctx.close();
    }
  });
  for (const ru of [false, true]) await run("answers: shown, an earlier save that never answers " + (ru ? "RU" : "EN"), async () => {
    const P = "answers, an earlier save without an answer" + (ru ? " RU" : "") + ": ", id = "DLD-0001", text = "Zz about, waiting" + ru;
    const { ctx, page, st, calls } = await open(browser);
    if (ru) await page.evaluate(() => setLang("ru"));
    await go(page, id); const g = hold(st, "add_note", id);
    await note(page, "Zz hangs" + ru); await sent(page, calls, "add_note"); await leave(page); await go(page, id);
    await page.click('#drawer [data-act="edit-about"]'); await calm(page); await page.fill("#pt-text", text);
    await page.clock.install(); await page.click(SAVE);
    await page.clock.runFor(13000); check(P + "it waits", (await at(page)).busy && count(calls, "personal_set") === 0);
    await page.clock.runFor(4000); await page.waitForFunction(() => !S.busy, null, { timeout: 3000 }).catch(() => {});
    const s = await page.evaluate(() => ({ busy: S.busy, v: (document.querySelector("#pt-text") || {}).value, inert: document.querySelectorAll("#drawer [inert]").length, off: document.querySelector("#drawer form.editor button[type=submit]").disabled }));
    check(P + "after about 15 seconds the form is free, with its text; nothing is sent", !s.busy && s.v === text && !s.inert && !s.off && count(calls, "personal_set") === 0, JSON.stringify(s));
    check(P + "and it is said plainly", (await errText(page)) === (ru ? "Ещё не сохранено: предыдущее сохранение пока без ответа. Текст на месте, сохраните ещё раз чуть позже." : "Not saved yet: the earlier save has not answered. Your text is still here, save again in a moment."), await errText(page));
    g.open(); await page.clock.runFor(1000); await calm(page);
    check(P + "its answer sends nothing by itself", count(calls, "personal_set") === 0 && (await page.inputValue("#pt-text")) === text);
    await page.click(SAVE); await page.clock.runFor(500); await idle(page);
    check(P + "Save then writes it", personal(id).about === text && !(await at(page)).edit, JSON.stringify(await at(page)));
    await ctx.close();
  });
  // every form reads the client when it opens; Save waits for that reading, but not for ever
  await run("answers: shown, every form reads the client", async () => {
    const { ctx, page, calls } = await open(browser);
    await go(page, "DLD-0001"); const read = [], missed = [];
    for (const edit of [...["name", "gender", "dob", "phone"].map((field) => ({ kind: "field", field, source: "value", value: "", basis: "" })), { kind: "park", reason: "" }, { kind: "delete", reason: "" }, { kind: "lookup", ref: "" },
      { kind: "owner", owner: "", reason: "" }, { kind: "contact" }, { kind: "note", note: "" }, { kind: "impdate", dkind: "", label: "", text: "" }, ...["sizes", "prefs", "address", "about"].map((group) => ({ kind: "personal", group })), "log"]) {
      const n = count(calls, "client");
      await page.evaluate((e) => { if (e === "log") logContactFromFoot(); else if (e.kind === "contact") startEdit({ ...e, ...contactValues(S.card.client) }); else if (e.kind === "personal") startPersonal(e.group, S.card); else startEdit(e); }, edit);
      await sent(page, calls, "client", n + 1); await calm(page);
      (count(calls, "client") === n + 1 ? read : missed).push(edit.group || edit.field || edit.kind || edit);
      await page.evaluate(() => cancelEdit()); await page.waitForFunction(() => !S.popping);
    }
    check("answers, a form opened: each of the 16 reads the client, once", read.length === 16 && !missed.length, missed.join());
    await ctx.close();
  });
  const contactSec = async (page) => { await cardTab(page, "overview"); if (!(await page.$("#ov-more"))) await page.click("#drawer .ov-more-btn"); await page.click("#drawer .contact-sec .aside-btn"); };
  await run("answers: shown, a colleague's Do not contact", async () => keeping(A, async (rec) => {
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A);
    rec.do_not_contact = true; rec.contact_note = "Zz do not call";
    let P = "answers, a mark set before the form was opened: ";
    await contactSec(page); await calm(page);
    check(P + "it is in the form, and named", (await page.isChecked("#dnc")) && (await page.inputValue("#contact-note")) === "Zz do not call" && (await underText(page)) === "Do not contact: changed meanwhile, now “Yes”.Contact note: changed meanwhile, now “Zz do not call”.", await underText(page));
    await page.fill("#referred-by", "DLD-0004"); await page.click(SAVE); await idle(page); await calm(page);
    let w = pay(calls, "set_contact").pop() || {};
    check(P + "it is not undone", w.do_not_contact === true && w.contact_note === "Zz do not call" && w.referred_by === "DLD-0004", JSON.stringify(w));
    if (await page.$("#drawer form.editor")) await cancel(page);
    P = "answers, a mark that the form's reading brings after Save: ";
    rec.do_not_contact = false; await page.evaluate(() => refreshCard()); await calm(page);
    let g = gate(), k = 0; st.on = (b) => (b.action === "client" && !k++ ? { late: g.p } : null);
    let n = count(calls, "set_contact"); await contactSec(page); await page.fill("#referred-by", "DLD-0005"); rec.do_not_contact = true; await page.click(SAVE); await calm(page);
    check(P + "Save waits for it", count(calls, "set_contact") === n && (await at(page)).busy);
    g.open(); await calm(page); await idle(page);
    check(P + "Save stops, the mark is there and it is said", count(calls, "set_contact") === n && (await page.isChecked("#dnc")) && (await page.inputValue("#referred-by")) === "DLD-0005" && (await errText(page)) === CHANGED.en && (await underText(page)) === "Do not contact: changed meanwhile, now “Yes”.", (await errText(page)) + " / " + (await underText(page)));
    await page.click(SAVE); await idle(page); await calm(page); w = pay(calls, "set_contact").pop() || {};
    check(P + "the next Save sends what is on screen", count(calls, "set_contact") === n + 1 && w.do_not_contact === true && w.referred_by === "DLD-0005", JSON.stringify(w));
    if (await page.$("#drawer form.editor")) await cancel(page);
    P = "answers, the form's reading fails: ";
    k = 0; st.on = (b) => (b.action === "client" && !k++ ? { answer: [500, { error: "Zz server." }] } : null);
    n = count(calls, "set_contact"); await contactSec(page); await page.fill("#referred-by", "DLD-0006"); await page.click(SAVE); await idle(page); await calm(page);
    check(P + "Save is not held up", count(calls, "set_contact") === n + 1 && !(await page.$("#drawer .form-err")), await errText(page));
    if (await page.$("#drawer form.editor")) await cancel(page);
    P = "answers, the form's reading takes long: ";
    g = gate(); k = 0; st.on = (b) => (b.action === "client" && !k++ ? { hold: g.p } : null);
    n = count(calls, "set_contact"); await contactSec(page); await page.fill("#referred-by", "DLD-0007");
    await page.clock.install(); await page.click(SAVE); await page.clock.runFor(4000);
    const early = count(calls, "set_contact"); await page.clock.runFor(2000); await sent(page, calls, "set_contact", n + 1); await calm(page);
    check(P + "Save goes on after about 5 seconds", early === n && count(calls, "set_contact") === n + 1, [n, early, count(calls, "set_contact")].join());
    g.open(); await ctx.close();
  }));
  await run("answers: shown, another owner meanwhile", async () => keeping(A, async (rec) => {
    const P = "answers, another owner since the page was opened: ";
    const { ctx, page, calls } = await open(browser);
    await go(page, A); await page.click("#drawer .ov-more-btn"); await page.click("#drawer .inline-btn"); await calm(page);
    const pick = await page.$$eval("#owner-new option", (o) => o.map((x) => x.value).filter(Boolean)), other = pick.find((x) => x !== rec.client_owner), mine = pick.find((x) => x !== other);
    await page.selectOption("#owner-new", mine); rec.client_owner = other; await page.evaluate(() => quietRefresh()); await calm(page);
    check(P + "said in the form", (await underText(page)) === "Owner: changed meanwhile, now “" + (await page.evaluate((o) => who(o), other)) + "”. Yours replaces it when you save.", await underText(page));
    await page.click(SAVE); await idle(page); await calm(page);
    check(P + "and Save sends the one chosen", (pay(calls, "assign_owner").pop() || {}).owner === mine && !(await at(page)).edit, JSON.stringify(pay(calls, "assign_owner")));
    await ctx.close();
  }));
  // a form whose place is gone: the record was merged or deleted elsewhere
  for (const [size, opts] of [[DESK, {}], [PHONE, { touch: true }]]) await run("answers: shown, merged elsewhere " + size.width, async () => {
    for (const state of ["merged", "deleted"]) for (const [kind, sel] of [["park", "#state-reason"], ["delete", "#state-reason"], ["lookup", "#lookup-ref"], ["merge", "#merge-reason"]]) await keeping(A, async (rec) => {
      const P = "answers, " + kind + " open, the record " + state + " elsewhere, " + size.width + ": ";
      const { ctx, page, errors } = await open(browser, size, opts);
      await go(page, A); await cardTab(page, "cleanup");
      await page.evaluate((k) => startEdit(k === "merge" || k === "lookup" ? { kind: "lookup", ref: "" } : { kind: k, reason: "" }), kind); await calm(page);
      if (kind === "merge") { await page.fill("#lookup-ref", B); await page.click(SAVE); await page.waitForSelector(sel); }
      await page.fill(sel, "Zz reason");
      Object.assign(rec, { record_state: state, merged_into: state === "merged" ? "DLD-0001" : null, state_by: "Tester", state_at: "2026-12-20T10:00:00Z" });
      await page.evaluate(() => quietRefresh()); await calm(page);
      const s = await page.evaluate(() => ({ typed: editTyped(), form: !!document.querySelector("#drawer form.editor"), ov: S.ov.join(), banner: !!document.querySelector("#drawer .review .banner") }));
      check(P + "the form is gone, the page says why, nothing counts as typed", !s.typed && !s.form && s.ov === "card" && s.banner, JSON.stringify(s));
      await page.goBack(); await calm(page);
      check(P + "one Back leads to the list, without a question", !(await page.$(".kit-confirm")) && !(await at(page)).id && errors.length === 0, JSON.stringify(await at(page)) + errors.join());
      await ctx.close();
    });
  });
  // the line that repeats what a form says
  await run("answers: shown, the line about a form", async () => {
    const { ctx, page, st, calls } = await open(browser);
    const refused = async (text) => {
      const g = gate(), n = count(calls, "add_note"); let k = 0;
      st.on = (b) => (b.action === "add_note" && !k++ ? { hold: g.p, answer: [409, { error: "Zz refused." }] } : null);
      await go(page, A); await cardTab(page, "overview"); await note(page, text); await sent(page, calls, "add_note", n + 1);
      await page.evaluate(() => setCardTab("purchases")); g.open(); await calm(page);
      return stays(page);
    };
    const LINE = "Not saved for " + A + ": Zz refused.";
    let line = await refused("Zz line one"); await page.evaluate(() => setCardTab("overview")); await calm(page);
    check("answers, the line about a form: it goes when the form is shown again", line === LINE && (await errText(page)) === "Zz refused." && !(await page.$("#toast-stay")), await stays(page));
    await cancel(page);
    line = await refused("Zz line two"); await page.evaluate(() => toastStay("Zz another line")); await page.click("#card-back"); await yes(page); await page.waitForFunction(() => !S.cardId); await calm(page);
    check("answers, the line about a form: it goes when the form is left, another line stays", line === LINE && (await stays(page)) === "Zz another line", await stays(page));
    await page.click("#toast-stay button");
    line = await refused("Zz line three"); await page.goBack(); await yes(page); await page.waitForFunction(() => !S.edit && !S.popping); await calm(page);
    check("answers, the line about a form: it goes when only the form is left", line === LINE && !(await page.$("#toast-stay")), await stays(page));
    await ctx.close();
  });
  for (const [w, h] of [[360, 640], [390, 844]]) for (const kb of [0, 260]) await run("answers: shown, a line and a phone's form " + w + " " + kb, async () => {
    const P = "answers, a line over a phone's form, " + w + (kb ? ", keyboard up" : "") + ": ";
    const { ctx, page } = await open(browser, { width: w, height: h }, { touch: true });
    await page.evaluate(() => setLang("ru")); await go(page, "DLD-0001");
    await page.evaluate(() => { for (const id of ["DLD-0003", "DLD-0004"]) toastStay(notSaved(id, new TypeError("x"))); });
    const over = [], small = [];
    // each field that takes typing or a choice, with the cursor in it: none lies under the line, nor do the form's buttons
    const look = async (name, box) => {
      if (kb) await page.evaluate((k) => { document.documentElement.style.setProperty("--kb", k + "px"); toastPlace(); }, kb);
      const r = await page.evaluate((b) => {
        const host = document.querySelector("#toast-stay"), t = host.getBoundingClientRect(), bad = [];
        for (const n of document.querySelectorAll(b + " :is(input, textarea, select, button)")) {
          if (n.disabled) continue;
          n.focus(); n.scrollIntoView({ block: "nearest" });
          const x = n.getBoundingClientRect();
          if (!x.width) continue;
          if (x.bottom > t.top + 1 && x.top < t.bottom - 1) bad.push(n.id || n.name || n.textContent);
        }
        return { bad, in: t.height > 40 && t.top >= 0 && t.bottom <= innerHeight, y: document.querySelector(b).getBoundingClientRect().height };
      }, box);
      if (r.bad.length || !r.in) over.push(name + ": " + r.bad.join());
      if (r.y < 180) small.push(name + " " + r.y);
    };
    for (const [name, start] of [["note", () => startEdit({ kind: "note", note: "" })], ["log", () => logContactFromFoot()], ["sizes", () => startPersonal("sizes", S.card)], ["prefs", () => startPersonal("prefs", S.card)],
      ["name", () => startEdit({ kind: "field", field: "name", source: "value", value: "Zz", basis: "" })], ["contact", () => startEdit({ kind: "contact", ...contactValues(S.card.client) })], ["lookup", () => startEdit({ kind: "lookup", ref: "" })]]) {
      await page.evaluate(start); await calm(page); await look(name, "#drawer .sheet");
      await page.evaluate(() => cancelEdit()); await page.waitForFunction(() => !S.popping);
    }
    await page.evaluate(() => { document.documentElement.style.setProperty("--kb", "0px"); toastPlace(); });
    await page.click("#card-back"); await page.waitForFunction(() => !S.cardId && !S.popping);
    await page.evaluate(() => openAddClient()); await page.waitForSelector(".addbox"); await look("add a client", ".addbox");
    check(P + "over no field and no button of any form", !over.length, over.join(" | "));
    check(P + "and the form keeps room", !small.length, small.join(" | "));
    await page.evaluate(() => { while (document.querySelector("#toast-stay button")) document.querySelector("#toast-stay button").click(); }); await calm(page);
    check(P + "with the line gone the form has the whole height", (await page.evaluate(() => Math.round(document.querySelector(".addbox").getBoundingClientRect().bottom) === innerHeight)));
    await ctx.close();
  });
  // the last look at the branch: a reading dropped during another write, a lost answer that did save, a form that closes under something else
  await run("answers: last, a reading dropped during a write beside the form", async () => keeping(A, async (rec) => {
    const P = "answers, a reading that lands during a refused removal: ";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, A); const r = gate(), w = gate(); let k = 0;
    st.on = (b) => (b.action === "client" && !k++ ? { hold: r.p } : b.action === "contact_remove" ? { hold: w.p, answer: REFUSED } : null);
    rec.do_not_contact = true;
    await page.evaluate(() => startEdit({ kind: "contact" })); await calm(page); await page.fill("#referred-by", "Zz R");
    await page.evaluate(() => { act("contact_remove", { contact_id: 1 }, "x"); }); await calm(page); r.open(); await calm(page);
    const g = gate(); st.on = (b) => (b.action === "client" ? { hold: g.p } : null);          // the reading after it is slow too
    w.open(); await calm(page); await page.click(SAVE); await calm(page);
    const early = count(calls, "set_contact"); g.open(); await idle(page); await calm(page);
    check(P + "Save waits for the client read again", early === 0 && count(calls, "client") === 3, early + " " + count(calls, "client"));
    check(P + "the colleague's mark is shown and not undone", rec.do_not_contact === true && !pay(calls, "set_contact").some((x) => !x.do_not_contact), JSON.stringify(pay(calls, "set_contact")));
    await ctx.close();
  }));
  await run("answers: last, a save that was stored and not answered", async () => {
    for (const kind of ["contact", "owner"]) for (const back of [false, true]) await keeping(A, async (rec) => {
      const P = "answers, " + kind + ", stored without an answer" + (back ? ", the page refreshed since" : "") + ": ", action = kind === "contact" ? "set_contact" : "assign_owner";
      const { ctx, page, st, calls } = await open(browser);
      await go(page, A); await page.evaluate((k) => startEdit(k === "contact" ? { kind: "contact" } : { kind: "owner", owner: "", reason: "" }), kind); await calm(page);
      if (kind === "contact") await page.fill("#contact-note", "Zz after 18:00");
      else { await page.selectOption("#owner-new", await page.$$eval("#owner-new option", (o, c) => o.map((x) => x.value).filter((x) => x && x !== c)[0], rec.client_owner)); await page.fill("#owner-reason", "Zz why"); }
      let k = 0; st.on = (b) => (b.action === action && !k++ ? { cut: "after" } : null);
      await page.click(SAVE); await errAt(page);
      if (back) { await page.evaluate(() => quietRefresh()); await calm(page); }
      await page.click(SAVE); await idle(page); await calm(page);
      check(P + "Save again closes the form: It was already saved.", !(await at(page)).edit && (await said(page)) === "It was already saved." && count(calls, action) === 1, (await said(page)) + " " + (await errText(page)));
      await ctx.close();
    });
    // it never arrived, and the person takes the change back: nothing is claimed
    await keeping(A, async () => {
      const { ctx, page, st, calls } = await open(browser);
      await go(page, A); await page.evaluate(() => startEdit({ kind: "contact" })); await calm(page); const was = await page.inputValue("#contact-note");
      let k = 0; st.on = (b) => (b.action === "set_contact" && !k++ ? { cut: "before" } : null);
      await page.fill("#contact-note", "Zz never came"); await page.click(SAVE); await errAt(page);
      await page.fill("#contact-note", was); await page.click(SAVE); await idle(page); await calm(page);
      check("answers, contact, not stored and changed back: Nothing has changed.", (await errText(page)).includes("Nothing has changed.") && count(calls, "set_contact") === 2, await errText(page));
      await ctx.close();
    });
  });
  await run("answers: last, merged elsewhere under the menu or the add form", async () => {
    for (const what of ["menu", "add"]) await keeping(A, async (rec) => {
      const P = "answers, merged elsewhere under " + what + ": ";
      const { ctx, page } = await open(browser);
      await go(page, A); await cardTab(page, "cleanup"); await page.evaluate(() => startEdit({ kind: "park", reason: "" })); await calm(page);
      if (what === "menu") await page.evaluate(() => openNav()); else await page.evaluate(() => openAddClient());
      await calm(page); const before = (await at(page)).ov;
      Object.assign(rec, { record_state: "merged", merged_into: "DLD-0001" }); await page.evaluate(() => quietRefresh()); await calm(page);
      check(P + "the steps stay as they were", (await at(page)).ov === before, before + " " + (await at(page)).ov);
      await page.goBack(); await calm(page);
      check(P + "Back closes what lies on top, the client stays", (await at(page)).id === A && !(await page.evaluate(() => S.navOpen || !!S.add)), JSON.stringify(await at(page)));
      await ctx.close();
    });
  });
  await run("answers: last, a second reading that never comes", async () => {
    const P = "answers, a reading without an answer after a lost save: ", id = "DLD-0001";
    const { ctx, page, st, calls } = await open(browser);
    await go(page, id); await page.click('#drawer [data-act="edit-about"]'); await calm(page); await page.fill("#pt-text", "Zz text kept");
    let k = 0; st.on = (b) => (b.action === "personal_set" && !k++ ? { cut: "before" } : b.action === "client" && k ? { hold: gate().p } : null);
    await page.click(SAVE); await errAt(page);
    await page.clock.install(); await page.click(SAVE); await page.clock.runFor(16000); await idle(page);
    check(P + "the form is free again with its text, nothing sent", !(await at(page)).busy && (await page.inputValue("#pt-text")) === "Zz text kept" && !(await page.$eval("#drawer form.editor .btn.subtle", (n) => n.disabled)) && count(calls, "personal_set") === 1, JSON.stringify(await at(page)));
    await ctx.close();
  });
};
