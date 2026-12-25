// The Task tracker's checks: the list and the open task beside it or over it, turning the device, the keyboard, paper. (node qa/test.js layout)
const { mock, yes, cfInfo, check, setup, other, taskOf, toastOn, focusIs, go, noHScroll, openMenu, shot, reading, edit } = require("./lib");
const { rich } = require("./states");

const FIRST = "Call back about the ring size", STOCK = "Count the showcase stock", ROW = (title) => `#list .task:has-text("${title}") .task-open`;
const open = async (page, title) => { await page.click(ROW(title)); await opened(page, title); };
const opened = (page, title) => page.waitForFunction((t) => S.panel && S.panel.task && S.panel.task.title === t && document.querySelector("#task-read"), title);
const closed = (page) => page.waitForSelector("#task-panel", { state: "detached" });
const quiet = (page, ms) => page.waitForTimeout(ms || 80);
// where the area of the open task stands, and what is shut
const area = (page) => page.evaluate(() => {
  const n = document.querySelector("#task-panel"), l = document.querySelector("#list > .screen"), b = (x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
  return { at: b(n), list: b(l), role: n.getAttribute("role"), modal: n.getAttribute("aria-modal"), name: n.getAttribute("aria-label"), listShut: !!document.querySelector("#list").inert, barShut: !!document.querySelector(".kit-top").inert, win: [innerWidth, innerHeight] };
});

module.exports = async (run, browser) => {
  for (const [w, h, kind, width] of [[1280, 800, "beside", 560], [1101, 800, "beside", 560], [1100, 800, "beside", 480], [901, 700, "beside", 480], [900, 1100, "full"], [768, 1024, "full"], [360, 740, "full"]]) {
    await run("area " + w, async () => {
      // notes long enough that the open task scrolls at every one of these sizes
      mock.reset(); taskOf(FIRST).notes = Array.from({ length: 30 }, (_, i) => "Zz line " + (i + 1)).join("\n");
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "lead", hash: "#/team", keep: true });
      await page.focus(ROW(FIRST)); await page.keyboard.press("Enter"); await opened(page, FIRST);
      await page.evaluate(() => scrollTo(0, 0)); await quiet(page);                   // the row may have been further down
      const a = await area(page);
      if (kind === "beside") {
        check("area " + w + ": the open task stands beside the list, " + width + " px wide, level with it", a.at[2] === width && a.at[0] === a.list[0] + a.list[2] + 24 && Math.abs(a.at[1] - a.list[1]) <= 1 && a.at[0] + a.at[2] === w - 24, a);
        check("area " + w + ": the list stays in use: nothing is shut, no veil, no dialog", !a.listShut && !a.barShut && a.role === null && a.modal === null && !(await page.$("[class*=scrim]")), a);
        check("area " + w + ": the keyboard stays on the row, which is marked as the open one", await focusIs(page, ".task.is-open .task-open") && (await page.getAttribute(ROW(FIRST), "aria-current")) === "true" && (await page.$$("#list [aria-current]")).length === 1);
        check("area " + w + ": where it stands and × stay at the top while the form scrolls", await page.evaluate(() => { const n = document.querySelector("#task-panel"); n.scrollTop = 200; const r = document.querySelector("#panel-close").getBoundingClientRect(), t = n.getBoundingClientRect().top, on = document.elementFromPoint(r.left + 22, r.top + 22); n.scrollTop = 0; return r.top >= t && r.bottom <= t + 64 && !!on && on.id === "panel-close"; }));
        check("area " + w + ": it is in sight to its end: longer than the window it scrolls by itself", a.at[1] + a.at[3] <= h && await page.evaluate(() => { const n = document.querySelector("#task-panel"); n.scrollTop = 1e6; const r = n.lastElementChild.getBoundingClientRect(); n.scrollTop = 0; return r.bottom <= innerHeight; }), a);
      } else {
        check("area " + w + ": the open task is a view of its own over the whole page", JSON.stringify(a.at) === JSON.stringify([0, 0, w, h]) && a.role === "dialog" && a.modal === "true" && a.name === FIRST, a);
        check("area " + w + ": the page behind it is shut", a.listShut && a.barShut, a);
        check("area " + w + ": the keyboard goes into it, and Tab stays in it", await page.evaluate(() => document.querySelector("#task-panel").contains(document.activeElement)) && await (async () => {
          for (let i = 0; i < 60; i++) { await page.keyboard.press("Tab"); if (!(await page.evaluate(() => document.querySelector("#task-panel").contains(document.activeElement)))) return false; } return true; })());
        await page.evaluate(() => { document.querySelector("#task-panel").scrollTop = 1e6; });
        check("area " + w + ": where it stands and × stay at the top while it scrolls", await page.evaluate(() => { const r = document.querySelector("#panel-close").getBoundingClientRect(); return r.top >= 0 && r.bottom <= 60 && r.height >= 44 && document.querySelector("#task-panel").scrollTop > 0; }));
      }
      check("area " + w + ": the list and the task stand in frames, nothing scrolls sideways", await noHScroll(page) && await page.evaluate(() => [...document.querySelectorAll("#list > .screen, #task-panel > .frame")].length === 3
        && [...document.querySelectorAll("#list > .screen, #task-panel > .frame")].every((n) => { const c = getComputedStyle(n); return c.borderTopWidth === "3px" && c.borderLeftWidth === "1px" && n.scrollWidth <= n.clientWidth; }) && (() => { const n = document.querySelector("#task-panel"); return n.scrollWidth <= n.clientWidth; })()));
      await shot(page, "t30-area-" + w);
      // each way out gives the keyboard back to the row
      await page.keyboard.press("Escape"); await closed(page); await quiet(page);
      check("area " + w + ": Escape closes it, the keyboard is on the row again, nothing is shut or marked", await focusIs(page, `#list .task[data-id="${taskOf(FIRST).task_id}"] .task-open`)
        && await page.evaluate(() => !document.querySelector("[inert]") && !document.querySelector("#list [aria-current]") && !document.querySelector(".with-task")));
      await open(page, FIRST); await page.click("#panel-close"); await closed(page); await quiet(page);
      check("area " + w + ": × does the same", await focusIs(page, `#list .task[data-id="${taskOf(FIRST).task_id}"] .task-open`));
      // Save leads back to reading, the keyboard is on Edit; from there the way out is the same
      await open(page, FIRST); await edit(page); await page.fill("#t-notes", "Zz note"); await page.click("#panel-save"); await reading(page, FIRST); await quiet(page);
      check("area " + w + ": Save leads back to reading, the keyboard is on Edit", !(await page.$("#task-form")) && await focusIs(page, "#panel-edit"));
      await page.keyboard.press("Escape"); await closed(page); await quiet(page);
      check("area " + w + ": and after a Save the keyboard is on the row again", await focusIs(page, `#list .task[data-id="${taskOf(FIRST).task_id}"] .task-open`));
      await page.click("#new-task"); await page.waitForSelector("#t-title"); await page.waitForFunction(() => document.activeElement && document.activeElement.id === "t-title");
      await page.keyboard.press("Escape"); await closed(page); await quiet(page);
      check("area " + w + ": a new task starts in its title; closed, the keyboard is on New task", await focusIs(page, "#new-task"));
      check("area " + w + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }

  await run("beside", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead", hash: "#/team" });
    await open(page, FIRST);
    await page.click(ROW(STOCK)); await opened(page, STOCK);
    check("beside: another row opens in its place", (await page.$$("#task-panel")).length === 1 && (await page.getAttribute(ROW(STOCK), "aria-current")) === "true" && (await page.$$("#list .is-open")).length === 1);
    await edit(page);
    // the list drawn again leaves the open task alone: the same box, its caret, its place
    await page.fill("#t-notes", "Zz typing"); await page.evaluate(() => { const n = document.querySelector("#t-notes"); n.zz = true; n.setSelectionRange(2, 4); document.querySelector("#task-panel").scrollTop = 60; });
    other("rep", "save", { task: { title: "Zz from somebody else", scope_id: 1, owner: "Zz Rita Rep" } });
    await page.evaluate(() => askAgain()); await page.waitForFunction(() => !S.loading); await quiet(page);
    check("beside: the list is asked for again: the open task is not drawn again", (await page.textContent("#cols")).includes("Zz from somebody else")
      && JSON.stringify(await page.evaluate(() => { const n = document.activeElement; return [n.id, n.zz, n.value, n.selectionStart, n.selectionEnd, document.querySelector("#task-panel").scrollTop]; })) === JSON.stringify(["t-notes", true, "Zz typing", 2, 4, 60]));
    // the search of the list is its own: Escape there does not close the task; the menu neither
    await page.fill("#t-notes", ""); await page.focus("#f-q"); await page.keyboard.press("Escape"); await quiet(page);
    check("beside: Escape in the list's search leaves the task open", !!(await page.$("#task-panel")));
    await openMenu(page); await page.keyboard.press("Escape"); await quiet(page);
    check("beside: Escape in the menu closes the menu only", !(await page.$("#kit-menu")) && !!(await page.$("#task-panel")));
    // a message stands over the list, never over the task
    await page.evaluate(() => { toast("Zz a passing word"); toastStay("Zz a word that stays, and is quite a bit longer than the other one, so that it needs a second line somewhere."); }); await quiet(page, 250);
    check("beside: messages keep off the open task", await page.evaluate(() => { const l = document.querySelector("#task-panel").getBoundingClientRect().left; return ["#toast", "#toast-stay"].every((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= l; }); }));
    check("beside: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // columns by scope become one list beside an open task: the row that was pressed stays in sight, and comes back to its column
  await run("the row stays in sight", async () => {
    mock.reset(); rich(mock);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead", hash: "#/team", keep: true });
    const cols = () => page.$$eval(".col", (c) => new Set(c.map((n) => Math.round(n.getBoundingClientRect().left))).size);
    const seen = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return r.top >= document.querySelector(".kit-top").getBoundingClientRect().bottom - 1 && r.bottom <= innerHeight + 1; });
    const ids = await page.$$eval(".col[data-scope=sales] .task", (n) => n.map((x) => x.getAttribute("data-id"))), sel = `.task[data-id="${ids[2]}"] .task-open`;
    check("row: columns side by side while no task is open", (await cols()) === 5, await cols());
    await page.$eval(sel, (n) => n.scrollIntoView({ block: "center", behavior: "instant" })); await quiet(page);
    await page.click(sel); await page.waitForSelector("#task-read"); await quiet(page);
    check("row: with a task open they are one list, and the pressed row is in sight", (await cols()) === 1 && await seen(sel), await page.$eval(sel, (n) => n.getBoundingClientRect().top));
    // the list scrolled to its end: the task does not slide under the bar
    const y = await page.evaluate(() => scrollY); await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" })); await quiet(page);
    check("row: at the end of a long list Edit and × are still in sight", await page.evaluate(() => scrollY > 0 && ["#panel-edit", "#panel-close"].every((s) => { const r = document.querySelector(s).getBoundingClientRect(), on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!on && !!on.closest(s); }) && document.querySelector("#task-panel").getBoundingClientRect().bottom <= innerHeight),
      await page.evaluate(() => [scrollY, document.querySelector("#panel-close").getBoundingClientRect().top]));
    await page.evaluate((v) => scrollTo({ top: v, behavior: "instant" }), y); await quiet(page);
    await page.click("#panel-close"); await closed(page); await quiet(page);
    check("row: closed: the columns are back, the row is in sight", (await cols()) === 5 && await seen(sel), await page.$eval(sel, (n) => n.getBoundingClientRect().top));
    check("row: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // On a phone and an upright iPad the pinned head names the task once its title has gone under it: one line, nothing moves
  await run("the title in the head", async () => {
    for (const [w, h, lang] of [[390, 844, "en"], [360, 740, "ru"], [768, 1024, "ru"]]) {
      mock.reset(); const t = rich(mock), at = "head " + w + " " + lang + ": "; t.notes = Array.from({ length: 40 }, (_, i) => "Zz line " + (i + 1)).join("\n");
      const { ctx, page, errors, net } = await setup(browser, { width: w, height: h }, { pass: "demo", hash: "#/my/" + t.task_id, keep: true, lang });
      await opened(page, t.title);
      const long = "Zz Послепродажное обслуживание и ремонт";
      if (lang === "ru") { await page.evaluate((x) => { S.doc.scopes.forEach((s) => { s.name_ru = x; }); renderPanel(); }, long); }      // an area with a long name
      const head = () => page.evaluate(() => { const g = (q) => { const r = document.querySelector(q); return r ? (({ left, top, width, height }) => [left, top, width, height].map((x) => Math.round(x * 10) / 10).join())(r.getBoundingClientRect()) : ""; }, n = document.querySelector("#head-title"), v = (x) => !!x && !!x.getClientRects().length && getComputedStyle(x).visibility === "visible" && getComputedStyle(x).opacity !== "0";
        return { at: [".panel-head", "#panel-edit", "#panel-close"].map(g).join(" "), title: v(n) ? n.textContent : "", crumb: v(document.querySelector(".panel-head .crumb")), lines: n ? Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)) : 0, cut: !!n && n.scrollWidth > n.clientWidth, dots: n && getComputedStyle(n).textOverflow, hidden: n && n.getAttribute("aria-hidden"), inside: !!n && n.getBoundingClientRect().right <= document.querySelector("#panel-edit, #panel-close").getBoundingClientRect().left && n.getBoundingClientRect().left >= 0 }; });
      const to = async (y) => { await page.evaluate((v) => { document.querySelector("#task-panel").scrollTop = v; }, y); await quiet(page); };
      const under = () => page.evaluate(() => Math.round(document.querySelector("#task-name, #t-title").getBoundingClientRect().bottom - document.querySelector(".panel-head").getBoundingClientRect().bottom));      // how far the title still reaches out from under the head
      const a = await head(), reach = await under();
      check(at + "the title in sight: the head shows where the task stands", a.title === "" && a.crumb, a);
      await to(reach - 6); const b = await head();
      check(at + "a last line of it in sight: still so", b.title === "" && b.crumb && (await under()) > 0, b);
      const place = await page.evaluate(() => document.querySelector("#t-facts").getBoundingClientRect().top);
      await to(reach + 4); const c = await head();
      check(at + "gone under the head: the head has the title, on one line, cut, clear of the buttons", c.title === t.title && !c.crumb && c.lines === 1 && c.cut && c.dots === "ellipsis" && c.inside, c);
      check(at + "nothing jumps: the head, Edit and × are where they were, the task has moved by the scroll alone", c.at === a.at && Math.abs(await page.evaluate(() => document.querySelector("#t-facts").getBoundingClientRect().top) - (place - 10)) <= 1, [a.at, c.at]);
      check(at + "Edit and × are 44 px", await page.evaluate(() => ["#panel-edit", "#panel-close"].every((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })));
      check(at + "read once: the title of the task is whole for a screen reader, the one in the head is only seen", c.hidden === "true" && (await page.getAttribute("#task-panel", "aria-label")) === t.title && (await page.textContent("#task-name")) === t.title);
      // a redraw where it stands, and back up
      await to(900); await page.evaluate(() => renderPanel());
      check(at + "drawn again further down: the title stays in the head at once", (await head()).title === t.title);
      await page.evaluate(() => toast("Zz a message")); await quiet(page, 250);
      check(at + "a message leaves the head free", await page.evaluate(() => { const r = document.querySelector("#toast").getBoundingClientRect(); return r.height > 0 && r.top >= document.querySelector(".panel-head").getBoundingClientRect().bottom && r.bottom <= innerHeight; }));
      await to(0); const d = await head();
      check(at + "back at the top: as at first", d.title === "" && d.crumb && d.at === a.at, d);
      // in the form: the title as it is on file, whatever is typed
      await edit(page); await page.fill("#t-title", "Zz typed, not saved"); await to(0); const e = await head();
      check(at + "in the form: its box in sight: where it stands", e.title === "" && e.crumb, e);
      await to((await under()) + 4); const f = await head();
      check(at + "in the form: its box gone: the title as saved, × where it was", f.title === t.title && !f.crumb && f.lines === 1 && f.inside && f.at.split(" ").pop() === a.at.split(" ").pop() && f.at.split(" ")[0] === e.at.split(" ")[0], [f, e.at]);
      // with the word that something is not saved: both, and the head no higher
      net.save = [250]; await page.click("#panel-save"); await page.fill("#t-notes", "Zz typed on"); await page.waitForFunction(() => !S.panel.busy && !saveNow); await to(300); const g = await head();
      check(at + "with 'Not saved yet' under it: the title now saved, the head as high as before", g.title === "Zz typed, not saved" && await page.isVisible("#head-unsaved") && g.at === f.at && await page.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), n = q("#head-title"), u = q("#head-unsaved"), p = q(".panel-head"); return n.bottom <= u.top + 1 && u.bottom <= p.bottom && n.top >= p.top; }), [g, f.at]);
      // on paper the title is there once; at 901 px and more the list says which task it is
      await page.evaluate(() => window.dispatchEvent(new Event("beforeprint"))); await page.emulateMedia({ media: "print" }); const pr = await head();
      check(at + "on paper: where it stands, not the title a second time", pr.title === "" && pr.crumb && !(await page.isVisible("#head-unsaved")), pr);
      await page.emulateMedia({ media: null }); await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
      await page.setViewportSize({ width: 1024, height: 768 }); await quiet(page, 150); await to(300); const wide = await head();
      check(at + "beside the list: where it stands stays", wide.title === "" && wide.crumb, wide);
      check(at + "no sideways scroll, no script errors", await noHScroll(page) && errors.length === 0, errors);
      await ctx.close();
    }
    mock.reset();
    const { ctx, page } = await setup(browser, { width: 390, height: 600 }, { pass: "demo" });
    await page.click("#new-task"); await page.waitForSelector("#task-form"); await page.evaluate(() => { document.querySelector("#task-panel").scrollTop = 400; }); await quiet(page);
    check("head, a new task: it has no title yet: 'New task' stays", !(await page.$("#head-title")) && /New task$/.test(await page.textContent(".panel-head .crumb")) && await page.evaluate(() => getComputedStyle(document.querySelector(".panel-head .crumb")).opacity === "1"));
    await ctx.close();
  });

  // an iPad is turned: beside the list ⇄ a view of its own, and nothing is lost
  await run("turned", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", hash: "#/team" });
    await open(page, STOCK); await edit(page);
    await page.fill("#t-comment", "Zz half a comment"); await page.fill("#t-notes", "Zz half a note"); await page.evaluate(() => document.querySelector("#t-notes").setSelectionRange(3, 7));
    const state = () => page.evaluate(() => { const a = document.activeElement; return [document.querySelector("#t-comment").value, document.querySelector("#t-notes").value, a.id, a.selectionStart, a.selectionEnd, location.hash.split("/")[1]]; });
    const was = JSON.stringify(await state());
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForFunction(() => document.querySelector("#task-panel").getAttribute("role") === "dialog"); await quiet(page);
    let a = await area(page);
    check("turned upright: a view of its own, the page behind it shut", a.at[2] === 768 && a.at[3] === 1024 && a.listShut && a.barShut, a);
    check("turned upright: the typing, the keyboard and the caret stay", JSON.stringify(await state()) === was, await state());
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForFunction(() => !document.querySelector("#task-panel").getAttribute("role")); await quiet(page);
    a = await area(page);
    check("turned back: beside the list again, nothing shut", a.at[2] === 480 && !a.listShut && !a.barShut && !(await page.$("[inert]")), a);
    check("turned back: the typing, the keyboard and the caret stay", JSON.stringify(await state()) === was, await state());
    // the question stands over it and outlives the turn
    await page.click("#panel-close"); await cfInfo(page);
    await page.setViewportSize({ width: 768, height: 1024 }); await quiet(page, 150);
    check("turned while the question is open: it stays, and Leave closes the task", (await page.$$(".kit-confirm")).length === 1); await yes(page); await closed(page); await quiet(page);
    check("turned while the question is open: afterwards nothing is shut", !(await page.$("[inert]")) && !(await page.$(".with-task")));
    // a lock while it lies over the page leaves nothing of it
    await page.click(ROW(STOCK)); await opened(page, STOCK); await page.evaluate(() => lockDown());
    check("locked over the page: nothing is left of it", await page.evaluate(() => document.querySelector("#app").children.length === 0 && !document.querySelector("#task-panel") && !document.querySelector("[inert]")));
    check("turned: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // while it saves its buttons are off: the keyboard waits in the task and goes back to where it was
  await run("keyboard over a save", async () => {
    const { ctx, page, errors, net } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead", hash: "#/team" });
    await open(page, STOCK); await edit(page); await page.fill("#t-notes", "Zz note"); net.save = [{ ms: 200, then: "refused" }];
    await page.focus("#panel-save"); await page.keyboard.press("Enter"); await quiet(page, 60);
    check("save: while it runs the keyboard is in the task", await page.evaluate(() => S.panel.busy && document.activeElement.id === "task-panel"));
    await page.waitForSelector("#panel-err:not([hidden])"); await quiet(page);
    check("save: it failed: the keyboard is on Save again", await focusIs(page, "#panel-save"), await page.evaluate(() => document.activeElement.id));
    check("save: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ---- paper: an open task whole, or the list; no bar, no tabs, no buttons
  // what stands side by side is of one height and in line; a box to tick looks the same in the list and in the task
  await run("in line", async () => {
    for (const w of [360, 390, 1024]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: 800 }, { pass: "demo", hash: "#/team", lang: "ru" });
      await open(page, FIRST);
      if (w === 1024) {
        const at = await page.$$eval(".filters > .filter", (l) => l.map((n) => { const r = n.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }));
        check("in line " + w + ": beside a task the filters stand two and two, one under the other", at.length === 4 && String(at[0]) === String(at[2]) && String(at[1]) === String(at[3]), at);
      }
      await page.fill("#t-step", "Zz step"); await page.click("#t-step-add"); await page.waitForSelector(".step-l input:not(:disabled):not(:checked)");
      const look = (sel) => page.evaluate((q) => { const n = document.querySelector(q), c = getComputedStyle(n), r = n.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), c.borderTopColor, c.borderTopLeftRadius, c.backgroundColor].join(" "); }, sel);
      const box = [await look("#list .tick-box"), await look("#task-panel .step-l input:not(:checked)")];
      check("in line " + w + ": the box of a step looks like the box of a task", box[0] === box[1], box);
      await edit(page);
      const foot = await page.$$eval(".form-foot .btn", (l) => l.map((n) => { const g = document.createRange(); g.selectNodeContents(n); return [n.textContent, Math.round(n.getBoundingClientRect().height), g.getClientRects().length, n.scrollWidth - n.clientWidth]; }));
      const gap = await page.evaluate(() => { const at = (s) => document.querySelector(s).closest(".field").getBoundingClientRect(), all = [at("#t-notes"), at("#t-checklist"), document.querySelector("#t-clients").getBoundingClientRect(), at("#t-piece")];
        const q = document.querySelector("#t-client-q").getBoundingClientRect(); return [Math.round(all[1].top - all[0].bottom), Math.round(all[3].top - q.bottom)]; });
      check("in line " + w + ": the same space under the search for a client as under the notes", gap[0] === gap[1], gap);
      check("in line " + w + ": Save and Cancel each on one line", foot.length === 2 && foot.every((x) => x[1] === 44 && x[2] === 1 && x[3] <= 0), foot);
      check("in line " + w + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // a piece's number stays whole at every width: it goes to the next line with all of it
  await run("a piece in a row", async () => {
    mock.reset(); const t = taskOf(FIRST); t.piece_ref = "RING-0057";
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 800 }, { pass: "demo", hash: "#/team", keep: true });
    const broken = await page.evaluate(async (title) => { const out = []; for (let w = 360; w >= 215; w -= 5) { document.querySelector("#list").style.width = w + "px"; const n = [...document.querySelectorAll("#list .task")].find((x) => x.textContent.includes(title)).querySelector(".sub"), k = n.textContent.indexOf("RING-0057");
      const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let x, at = 0; const r = document.createRange(); while ((x = walk.nextNode())) { if (at + x.length > k) { r.setStart(x, k - at); r.setEnd(x, k - at + 9); break; } at += x.length; }
      if (r.getClientRects().length > 1 && new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1) out.push(w); } return out; }, FIRST);
    check("a piece in a row: its number never breaks at the hyphen", broken.length === 0, broken);
    check("a piece in a row: no script errors", errors.length === 0, errors);
    await ctx.close(); mock.reset();
  });

  await run("paper", async () => {
    mock.reset(); const t = rich(mock), dayIn = (d) => Number(d.slice(8)) + " " + "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[Number(d.slice(5, 7)) - 1];
    for (const [w, h] of [[1280, 800], [390, 844]]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "demo", hash: "#/my/" + t.task_id, keep: true });
      await opened(page, t.title);
      const paper = async () => { await page.evaluate(() => window.dispatchEvent(new Event("beforeprint"))); await page.emulateMedia({ media: "print" }); await quiet(page, 150); };
      const screen = async () => { await page.emulateMedia({ media: null }); await page.evaluate(() => window.dispatchEvent(new Event("afterprint"))); await quiet(page, 150); };
      const words = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
      const ink = () => page.evaluate(() => [...document.querySelectorAll(".kit-head, .kit-tabs, .btn:not(.seg .btn[aria-pressed=true]), .toast, input:not([type=checkbox]), textarea, select")].filter((n) => n.getClientRects().length).map((n) => n.id || n.className));
      await page.setViewportSize({ width: 718, height: 1000 });                     // a sheet
      await paper();
      const got = await words(), whole = t.notes.split("\n").concat(t.title, t.piece_ref, t.helper, t.owner, t.checklist.map((c) => c.body), ["Zz The client writes that she would rather come on Friday after six, with her sister. Please have both rings ready, the certificate and the smaller box.", "Zz Done."], ["In progress", "High", "Zz Amira Stone", "Zz Clara Vale", dayIn(t.due_on) + " " + t.due_on.slice(0, 4)]);
      check("paper " + w + ": the open task is there whole, its long texts too", whole.every((x) => got.includes(x)), whole.filter((x) => !got.includes(x)));
      check("paper " + w + ": no bar, no tabs, no buttons, no boxes, no list", (await ink()).length === 0 && !(await page.$eval("#list", (n) => n.getClientRects().length)), await ink());
      const box = await page.evaluate(() => { const n = document.querySelector("#task-panel"); return [getComputedStyle(n).position, n.scrollHeight - n.clientHeight, document.documentElement.scrollHeight - n.offsetHeight, n.scrollWidth - n.clientWidth]; });
      check("paper " + w + ": nothing scrolls or is cut", box[0] === "static" && box[1] <= 1 && box[2] >= 0 && box[3] <= 0, box);
      await screen(); await page.setViewportSize({ width: w, height: h }); await quiet(page, 150);
      check("paper " + w + ": afterwards the page is as it was", !(await page.$(".on-paper")) && (await area(page)).at[2] === (w > 900 ? 560 : w) && (await page.textContent("#task-name")) === t.title);
      await page.click("#panel-close"); await closed(page);
      await page.setViewportSize({ width: 718, height: 1000 }); await paper();
      const list = await words();
      check("paper " + w + ": the list with its groups, rows and dates, and which ribbon it is", ["My tasks", "Shop floor", "due " + dayIn(t.due_on)].every((x) => list.includes(x)) && !list.includes("Backoffice") && !list.includes("Mark done") && !list.includes("Refresh") && (await ink()).length === 0, list.slice(0, 300));
      check("paper " + w + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });
};
