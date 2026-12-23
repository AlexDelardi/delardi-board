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
        g.open();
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
      check(P + field + ": the untouched value is the new one", s.v === shown && s.b && s.e === value, JSON.stringify(s));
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
};
