// "Same design?" under the review queue, and what an upload's preview says of new references (Catalogue folding, step 3).
// One of the files qa/test.js runs; alone:  node qa/test.js samedesign
const { mock, check, norm, yes, setup, noHScroll, handedOver, makeUpload, impRows } = require("./lib");

const decided = () => mock.calls.filter((c) => c.action === "design_decide").map(({ token, action, ...x }) => JSON.stringify(x));
const start = async (browser, vp, opts = {}, prep = (m) => m.askSame()) => {
  const o = await setup(browser, vp, { hash: "#/review", login: true, ...opts });
  prep(mock);
  await o.page.reload();
  await o.page.waitForSelector("#rv-host[data-draws]");
  return o;
};
const qs = (page) => page.$$eval("#sd-host .sd-q", (ns) => ns.map((n) => n.getAttribute("data-model")).join());
const tab = (page) => page.$eval("#tab-review", (n) => n.textContent.trim());

module.exports = async (run, browser) => {
  await run("same design: questions and answers", async () => {
    const { ctx, page, errors, foreign } = await start(browser, { width: 1280, height: 800 });
    await page.waitForSelector("#sd-host .sd-q");
    await page.waitForFunction(() => S.reviewCount === 7);
    check("same: the tab counts both kinds of question", (await tab(page)) === "Review 7", await tab(page));
    const q1 = norm(await page.textContent('.sd-q[data-model="ZZ-AT-0201-R"]'));
    check("same: both sides with name, reference, gold and price, and why it is asked", ["New arrival", "On this card now", "ZZ-AT-0201-R", "ZZ-AT-0201-B", "Rose gold", "White gold", "3 versions on this card", "Asked because the prices are far apart."].every((w) => q1.includes(w)), q1);
    check("same: two pictures; without one it says No photo", (await page.$$('.sd-q[data-model="ZZ-AT-0201-R"] img.sd-pic')).length === 2 && norm(await page.textContent('.sd-q[data-model="ZZ-AT-0310-B"]')).includes("No photo"));
    check("same: a question between two cards has a Same design button for each and one Keep apart", (await page.$$('.sd-q[data-model="ZZ-AT-0310-B"] [data-same]')).length === 2 && (await page.$$('.sd-q[data-model="ZZ-AT-0310-B"] [data-apart]')).length === 1);
    check("same: every button is 44 px and says for which reference", await page.$$eval("#sd-host button", (ns) => ns.every((n) => n.getBoundingClientRect().height >= 43.5 && /ZZ-AT-/.test(n.getAttribute("aria-label")))));
    check("same: an answer another one stands on has no Undo", !(await page.$('[data-undo="5"]')) && !!(await page.$('[data-undo="7"]')));
    // same design, at once; a second press while it is on its way does nothing
    mock.delay.design_decide = 250;
    await page.evaluate(() => { const b = document.querySelector('[data-same="ZZ-AT-0201-B"]'); b.click(); b.click(); document.querySelector('[data-apart="ZZ-AT-0201-R"]').click(); });
    check("same: nothing can be pressed while an answer is on its way", await page.$$eval("#sd-host button", (ns) => ns.every((n) => n.disabled)));
    await page.waitForSelector('.sd-q[data-model="ZZ-AT-0201-R"]', { state: "detached" });
    check("same: Same design is sent once, with the card", decided().join() === '{"model_id":"ZZ-AT-0201-R","answer":"join","with":"ZZ-AT-0201-B"}', decided().join());
    check("same: said, counted, and in the latest answers with Undo", (await tab(page)) === "Review 6" && /One card now\./.test(await page.textContent("#toast")) && /^ZZ-AT-0201-R: same design as ZZ-AT-0201-B/.test(norm(await page.textContent(".sd-list li"))), await tab(page));
    check("same: the keyboard stays in the section", await page.evaluate(() => !!document.activeElement.closest("#sd-host")));
    await page.click('.sd-q[data-model="ZZ-AT-0310-B"] [data-same="ZZ-AT-0311-R"]');
    await page.waitForFunction(() => !document.querySelector("#sd-host .sd-q"));
    check("same: of two cards, the one pressed", decided()[1] === '{"model_id":"ZZ-AT-0310-B","answer":"join","with":"ZZ-AT-0311-R"}', decided()[1]);
    // undo brings the question back
    await page.click(".sd-list li:first-child [data-undo]");
    await page.waitForSelector('.sd-q[data-model="ZZ-AT-0310-B"]');
    check("same: Undo asks again", decided()[2] === '{"model_id":"ZZ-AT-0310-B","answer":"undo","log_id":902}' && (await tab(page)) === "Review 6", decided()[2]);
    await page.click('[data-apart="ZZ-AT-0310-B"]');
    await page.waitForFunction(() => !document.querySelector("#sd-host .sd-q"));
    check("same: Keep apart", decided()[3] === '{"model_id":"ZZ-AT-0310-B","answer":"apart"}' && /^ZZ-AT-0310-B: kept apart from/.test(norm(await page.textContent(".sd-list li"))), decided()[3]);
    check("same: no script errors, nothing asked elsewhere", !errors.length && !foreign.length, errors.concat(foreign).join(" | "));
    await ctx.close();
  });

  await run("same design: refusals and late answers", async () => {
    const { ctx, page, errors } = await start(browser, { width: 1280, height: 800 });
    await page.waitForSelector("#sd-host .sd-q");
    mock.same.open.shift();                                      // answered on another device
    await page.click('[data-same="ZZ-AT-0201-B"]');
    await page.waitForSelector('.sd-q[data-model="ZZ-AT-0201-R"]', { state: "detached" });
    check("refused: a question answered elsewhere goes, and says why", /closed already/.test(await page.textContent("#toast")) && (await tab(page)) === "Review 6", await tab(page));
    mock.same.open[0].cards.shift();                             // the card is no longer one of the two
    await page.click('[data-same="ZZ-AT-0310-R"]');
    await page.waitForSelector(".sd-q .form-err:not([hidden])");
    check("refused: a question that changed is shown as it is now, with the reason", /has changed/.test(await page.textContent(".sd-q .form-err")) && (await page.$$(".sd-q .sd-face")).length === 2);
    mock.same.lately[0].can_undo = false;
    await page.click('[data-undo="7"]');
    await page.waitForSelector(".sd-list .form-err");
    check("refused: an undo that is no longer the last says so in its line", /Undo that first/.test(await page.textContent('.sd-list li[data-log="7"]')) && !(await page.$('[data-undo="7"]')));
    // the service is down: the question stays and can be pressed again
    mock.failWhen = (b) => b.action === "design_decide";
    await page.click('[data-apart="ZZ-AT-0310-B"]');
    await page.waitForFunction(() => S.sd && !S.sd.busy);
    check("fault: the question stays, with its buttons", (await qs(page)) === "ZZ-AT-0310-B" && !(await page.$eval("[data-apart]", (n) => n.disabled)));
    mock.failWhen = null;
    // a lock while an answer is on its way
    mock.delay.design_decide = 500;
    await page.click('[data-apart="ZZ-AT-0310-B"]');
    await page.waitForTimeout(100);
    await page.click(".kit-head .kit-hbtn >> text=Lock");
    await handedOver(page);
    await page.waitForTimeout(700);
    check("lock: a late answer draws nothing and keeps nothing", await page.evaluate(() => S.locked && S.sd === null && S.reviewCount === null && !document.querySelector("#sd-host .sd-q")));
    check("refused: no script errors", !errors.length, errors.join(" | "));
    await ctx.close();
  });

  await run("same design: who sees it, and empty", async () => {
    let o = await start(browser, { width: 1280, height: 800 }, {}, (m) => { m.reviews.length = 0; m.askSame(); });
    await o.page.waitForSelector("#sd-host .sd-q");
    check("only these questions: no \"No open reviews.\" above them", !(await o.page.$("#rv-empty")) && (await tab(o.page)) === "Review 2", await tab(o.page));
    await o.ctx.close();
    o = await start(browser, { width: 1280, height: 800 }, {}, (m) => { m.setRight("demo", "manage", false); m.askSame(); });
    await o.page.evaluate(() => { S.rights.manage = false; S.sd = null; renderAll(); });
    await o.page.waitForTimeout(200);
    check("without the manage right: not shown", !(await o.page.$("#sd-host .sd")));
    await o.ctx.close();
    o = await start(browser, { width: 1280, height: 800 }, {}, () => {});
    await o.page.waitForFunction(() => S.reviewCount === 5);
    check("nothing asked and nothing answered: no heading", !(await o.page.$("#sd-host .sd")) && (await tab(o.page)) === "Review 5");
    await o.ctx.close();
  });

  await run("same design: narrow and Russian", async () => {
    for (const [w, h] of [[360, 720], [390, 844], [768, 1024], [1024, 768], [1850, 1000]]) {
      const o = await start(browser, { width: w, height: h }, w < 1100 ? { touch: true } : {});
      await o.page.waitForSelector("#sd-host .sd-q");
      await o.page.evaluate(() => setLang("ru"));
      check(`same ${w} RU: no sideways scroll, the two pictures side by side`, await noHScroll(o.page) && await o.page.$$eval('.sd-q[data-model="ZZ-AT-0201-R"] .sd-face', (ns) => Math.abs(ns[0].getBoundingClientRect().top - ns[1].getBoundingClientRect().top) < 1));
      if (w === 360) check("same RU: every word", !/[A-Za-z]{3,}/.test(norm(await o.page.textContent("#sd-host")).replace(/Z[zZ][A-Za-z0-9 -]*(ring|Onda with a rather long name for one card)?|Stock Manager|UZS/g, "")), norm(await o.page.textContent("#sd-host")));
      await o.ctx.close();
    }
  });

  await run("upload: new references find their card", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    const w = (a) => ({ model_id: a, article: a, model_name: "Zz Duna" });
    mock.designSay = { "ZZ-NW-1R": { result: "joins", with: [w("ZZ-NW-1B"), w("ZZ-NW-1G")], reasons: [] }, "ZZ-NW-2R": { result: "check", with: [w("ZZ-NW-2B")], reasons: ["price_gap", "stones_differ"] }, "ZZ-NW-3R": { result: "new", with: [], reasons: [] } };
    const line = (a, s) => ({ "Бренд": "Zz Atelier", "Артикул": a, "Серийный номер": s, "Категория": "Кольцо" });
    const file = await makeUpload(page, "zz_new.xlsx", [line("ZZ-NW-1R", "ZZ.N.1"), line("ZZ-NW-2R", "ZZ.N.2"), line("ZZ-NW-3R", "ZZ.N.3")]);
    await page.setInputFiles("#imp-file", file);
    await page.waitForSelector("#imp-rows");
    let rs = await impRows(page);
    check("upload: New version, Please check, New design", rs.map((r) => r.tags[1]).join() === "New version,Please check,New design", rs.map((r) => r.tags.join("+")).join());
    check("upload: which card it joins, and how many more versions are on it", rs[0].msgs.includes("Joins the card of ZZ-NW-1B +1."), rs[0].msgs.join("|"));
    check("upload: what it looks like and why it is asked", rs[1].msgs.some((m) => m.startsWith("Looks like ZZ-NW-2B, but the prices are far apart, the stones differ.")), rs[1].msgs.join("|"));
    check("upload: the counts, and nothing is held back", /New references: 3 · Join a card: 1 · To check in Review: 1/.test(norm(await page.textContent("#imp-summary-line"))) && (await page.textContent("#imp-apply")).trim() === "Load 3 rows", await page.textContent("#imp-summary-line"));
    await page.click("#imp-apply"); await yes(page);
    await page.waitForSelector("#imp-to-review");
    await page.waitForFunction(() => S.reviewCount === 6);
    check("upload: the tab counts the new question", (await tab(page)) === "Review 6");
    await page.click("#imp-to-review");
    await page.waitForSelector('.sd-q[data-model="ZZ-NW-2R"]');
    check("upload: and one press leads to it", true);
    // the sorting fails: the file can be loaded and it is said
    mock.designSay = "failed";
    await page.evaluate(() => go("#/import"));
    await page.waitForSelector("#imp-file", { state: "attached" });
    await page.setInputFiles("#imp-file", await makeUpload(page, "zz_new2.xlsx", [line("ZZ-NW-4R", "ZZ.N.4")]));
    await page.waitForSelector("#imp-unsorted");
    rs = await impRows(page);
    check("upload, sorting failed: the preview stands, and says so", rs[0].tags[1] === "New design" && !(await page.$eval("#imp-apply", (n) => n.disabled)));
    await page.click("#imp-apply"); await yes(page);
    await page.waitForSelector("#imp-done");
    check("upload, sorting failed: loaded, and says when it is made good", /the next Colibri load sorts them/.test(await page.textContent("#imp-done")) && !(await page.$("#imp-to-review")));
    check("upload: no script errors", !errors.length, errors.join(" | "));
    await ctx.close();
  });
};
