// The CRM's checks, answers that come late, crossed, cut or refused (6.5a, A2): a save, a look-up or a refresh of one
// client never moves or draws over another page; every refusal is said; a note is not written twice after a lost answer.
// Run by qa/test.js: node qa/test.js answers
const { mock, BUILT, PAGE_URL, check, setup, settled, drawerIdle, cardTab, norm, yes, gates } = require("./lib");

const DESK = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
const A = "DLD-0003", B = "DLD-0004";
const H = { "Access-Control-Allow-Origin": "*" };
const REFUSED = [409, { error: "A contact can be removed only within 15 minutes of logging it." }];
// The stand-in with a hand on its answers. st.on(body) says what happens to a call: nothing (answered at once), or
// { hold: promise }: worked out now, sent when the promise ends; { answer: [status, data] }: a refusal;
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
    const [status, data] = x.answer || mock.handle(body);
    const text = JSON.stringify(data);
    if (x.hold) await x.hold;
    if (x.cut === "after") return route.abort();
    await route.fulfill({ status, contentType: "application/json", headers: H, body: x.cut === "body" ? text.slice(0, 40) : text }).catch(() => {});
  });
  await settled(s.page);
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
    await note(page, "Zz quick note");
    await page.waitForFunction(() => !S.edit && !S.busy); await drawerIdle(page); await calm(page);
    const now = await at(page);
    check(P + "one write, no read of the client before it", count(calls, "add_note") === 1 && count(calls, "client") === 1, JSON.stringify(calls.map((c) => c.action)));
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
    await page.goBack(); await calm(page);
    check(P + "the note is on its way: nothing is asked, the form is gone", !(await page.$(".kit-confirm")) && !(await at(page)).edit);
    g.open(); await calm(page);
    const s = await at(page);
    check(P + "one step back, not two: the form is gone, the client stays", s.id === A && s.ov === "card" && s.hash === "#" + A && !s.edit, JSON.stringify(s));
    // Back and the answer at the same time
    const g2 = hold(st, "add_note", A);
    await note(page, "Zz back in a save 2"); await sent(page, calls, "add_note", 2);
    await Promise.all([page.goBack(), g2.open()]); await calm(page);
    const t = await at(page);
    check(P + "Back and the answer at once: the same place", t.id === A && t.ov === "card" && t.hash === "#" + A && !t.edit && !t.busy && (await page.textContent("#drawer .timeline")).includes("Zz back in a save 2"), JSON.stringify(t));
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
    let down = true; st.on = (b) => (down && ["add_note", "client"].includes(b.action) ? { cut: b.action === "client" ? "before" : "after" } : null);
    await note(page, "Zz all down"); await page.waitForSelector("#drawer .form-err");
    const w = count(calls, "add_note");
    await page.click(SAVE); await page.waitForFunction(() => !S.busy); await calm(page);
    check(P + "the look fails too: nothing is written, the text stays, it is said", count(calls, "add_note") === w && (await page.inputValue("#note-text")) === "Zz all down" && /^No connection/.test(await page.textContent("#drawer .form-err")));
    down = false; await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy); await calm(page);
    check(P + "the third Save finds it", notesOf(A, "Zz all down") === 1 && (await said(page)) === "It was already saved.", notesOf(A, "Zz all down") + " " + (await said(page)));
    // a refusal is not a lost answer: no look first
    n = 0; st.on = (b) => (b.action === "add_note" && !n++ ? { answer: [409, { error: "Write the note first." }] } : null);
    const r = count(calls, "client");
    await note(page, "Zz refused once"); await page.waitForSelector("#drawer .form-err"); await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy);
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
      st.on = (b) => (b.action === "add_note" && !n++ ? { cut } : b.action === "client" && b.id === A && !m++ ? { hold: g.p } : null);
      const w = count(calls, "add_note"), r = count(calls, "client");
      await note(page, "Zz left, " + cut); await page.waitForSelector("#drawer .form-err");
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
};
