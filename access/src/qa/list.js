// The list of people that People and Rights share, the addresses, reading again, every width, paper. (Run by qa/test.js.)
const { mock, yes, no, check, setup, noHScroll, names, callsOf, go, shot, person, choose, openCard, cell } = require("./lib");

const idOf = (n) => person(n).person_id;
const at = (page) => page.evaluate(() => location.hash);
const idle = (page) => page.waitForFunction(() => !S.snap.busy);

module.exports = async (run, browser) => {
  await run("the list", async () => {
    const qa = mock.people.find((p) => p.name === "Claude QA"); qa.active = true;
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { keep: true });
    const heads = () => page.$$eval("#who-groups .group-head", (hs) => hs.map((h) => h.textContent).join("|"));
    check("groups: a test login that is switched on stands with the test logins and says so, not among the active", (await heads()) === "Active5|Switched off1|Test logins1" && (await page.textContent("#people-test .person-state")) === "switched on" && /switched on, test login/.test(await page.getAttribute("#people-test .person-open", "aria-label")) && !(await names(page, "#people-on")).includes("Claude QA"), await heads());
    await page.fill("#who-q", "sales rep");
    check("search: by role, over the groups, with their counts", (await heads()) === "Active2" && (await names(page, "#who-groups")).join() === "Zz Rita Rep,Zz Nina New", await heads());
    await page.fill("#who-q", "GARY");
    check("search: by name, whatever the case", (await names(page, "#who-groups")).join() === "Zz Gone Gary");
    await page.fill("#who-q", "nobody at all");
    check("search: nobody found is said", (await page.textContent("#people-none")) === "Nobody by that name.");
    await page.fill("#who-q", "rita"); await openCard(page, "Zz Rita Rep"); await page.click("#panel-rights"); await page.waitForSelector("#rights-host");
    check("search: it stays from People to Rights, and the person stays chosen", (await page.inputValue("#who-q")) === "rita" && (await names(page, ".is-chosen")).join() === "Zz Rita Rep" && (await page.textContent("#rights-of")) === "Rights of Zz Rita Rep");
    await page.focus("#who-q"); await page.evaluate(() => load("snap")); await idle(page);
    check("search: reading again leaves the words and the focus", (await page.inputValue("#who-q")) === "rita" && await page.evaluate(() => document.activeElement.id === "who-q"));
    check("list: no script errors", errors.length === 0, errors);
    await ctx.close(); mock.reset();
  });

  await run("addresses", async () => {
    const rita = "/" + idOf("Zz Rita Rep"), lena = "/" + idOf("Zz Lena Lead");
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/people" + rita });
    check("address: a person's card opens from it", (await page.textContent("#panel-title")) === "Zz Rita Rep");
    await openCard(page, "Zz Lena Lead");
    check("address: it names the person", (await at(page)) === "#/people" + lena);
    await page.goBack(); await page.waitForFunction(() => document.querySelector("#panel-title").textContent === "Zz Rita Rep");
    check("address: Back goes to the person before", (await at(page)) === "#/people" + rita);
    await page.goForward(); await page.waitForFunction(() => document.querySelector("#panel-title").textContent === "Zz Lena Lead");
    // an id nobody has: never somebody else
    for (const s of ["people", "rights"]) {
      await go(page, "#/" + s + "/zz-nobody"); await page.waitForSelector("#screen-" + s + " #one-none");
      check("unknown id on " + s + ': "Choose a person", nobody is marked, no card, no rights', (await page.textContent("#one-none")) === "Choose a person" && !(await page.$(".is-chosen")) && !(await page.$("#person-panel")) && !(await page.$(".cell")));
    }
    await go(page, "#/rights" + rita); await page.waitForSelector("#rights-host");
    // the person is gone from the file while their rights stand on the page
    const i = mock.people.findIndex((p) => p.name === "Zz Rita Rep"), [gone] = mock.people.splice(i, 1);
    await page.click("#refresh"); await page.waitForSelector("#one-none");
    check("somebody who is no longer there: their rights go, nobody else's take the place", !(await page.$(".cell")) && (await at(page)) === "#/rights" + rita);
    mock.people.splice(i, 0, gone);
    check("addresses: no script errors", errors.length === 0, errors);
    await ctx.close();
    // the same person again after typing that was dropped: opens, and Back is not taken for it
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }));
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz typed"); await page.waitForTimeout(50);
    await page.click("#panel-close"); await yes(page); await page.waitForSelector("#one-none");
    await page.click(`#who-list li[data-id="${idOf("Zz Nina New")}"] .person-open`); await page.waitForTimeout(300);
    check("closed after typing, the same person opens again", !!(await page.$("#person-panel")) && (await page.inputValue("#p-role")) === "Sales Rep");
    for (const n of ["Zz Omar Fresh", "Zz Vera Fresh"]) {
      await page.click("#add-person"); await page.waitForSelector("#p-name", { timeout: 2000 }).catch(() => 0);
      await page.fill("#p-name", n); await page.click("#panel-save"); await page.waitForSelector("#code-dialog"); await page.click("#code-ok");
    }
    check("one person after the other can be added", !!person("Zz Vera Fresh") && (await at(page)) === "#/people/" + idOf("Zz Vera Fresh"));
    check("addresses again: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("the picker", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    check("phone: no list, a picker with nobody in it", !(await page.isVisible(".who-frame")) && (await page.$eval("#who", (s) => s.options[s.selectedIndex].textContent)) === "Choose a person" && !!(await page.$("#one-none")));
    await openCard(page, "Zz Rita Rep");
    check("phone: choosing opens the card, the picker names the person", (await at(page)) === "#/people/" + idOf("Zz Rita Rep") && /^Zz Rita Rep/.test(await page.$eval("#who", (s) => s.options[s.selectedIndex].textContent)));
    await page.fill("#p-role", "Zz typed"); await page.selectOption("#who", idOf("Zz Lena Lead")); await no(page);
    check("phone: Stay keeps the person, and the picker still names them", (await page.inputValue("#p-role")) === "Zz typed" && (await page.inputValue("#who")) === idOf("Zz Rita Rep"));
    await page.selectOption("#who", idOf("Zz Lena Lead")); await yes(page); await page.waitForFunction(() => document.querySelector("#panel-title").textContent === "Zz Lena Lead");
    check("phone: Leave goes to the one who was picked", (await page.inputValue("#who")) === idOf("Zz Lena Lead"));
    check("picker: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("reading again", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const n = (a) => callsOf(a).length;
    check("fresh: one reading at the start, with its time and Refresh beside the title", n("snapshot") === 1 && /^As of \d\d:\d\d$/.test(await page.textContent(".page-name #as-of")) && await page.isEnabled(".page-name #refresh"));
    // changed by somebody else: seen on the next entering, on coming back to the page, and by Refresh
    person("Zz Rita Rep").rights.can_view_stock = true;
    await go(page, "#/rights/" + idOf("Zz Rita Rep")); await page.waitForSelector('.cell[data-right="can_view_stock"][aria-pressed="true"]');
    check("entering Rights reads again", n("snapshot") === 2);
    await idle(page); person("Zz Rita Rep").rights.can_view_stock = false;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await page.waitForSelector('.cell[data-right="can_view_stock"][aria-pressed="false"]');
    check("coming back to the page reads again", n("snapshot") === 3);
    await idle(page); person("Zz Rita Rep").rights.can_view_stock = true;
    await page.click("#refresh"); await page.waitForSelector('.cell[data-right="can_view_stock"][aria-pressed="true"]');
    check("Refresh reads again", n("snapshot") === 4);
    // a reading that fails: the old one stays, with its time
    mock.lost.snapshot = "drop"; await page.click("#refresh"); await page.waitForSelector("#stale-err");
    check("a reading that fails is said, what stands there keeps its time", /What stands below is from \d\d:\d\d\./.test(await page.textContent("#stale-err")) && (await page.$$(".cell[data-right]")).length === 25);
    await page.click("#refresh"); await page.waitForSelector("#stale-err", { state: "detached" });
    // typing stays through a reading, and what was not touched follows the file
    await go(page, "#/people"); await openCard(page, "Zz Nina New"); await idle(page);
    await page.fill("#p-role", "Zz half typ"); person("Zz Nina New").rep = "Zz Nina X.";
    await page.focus("#p-role"); await page.evaluate(() => { document.querySelector("#p-role").setSelectionRange(3, 3); document.dispatchEvent(new Event("visibilitychange")); });
    await page.waitForFunction(() => document.querySelector("#p-rep").value === "Zz Nina X.");
    check("reading again keeps what is typed, the focus and the caret; the other boxes follow", (await page.inputValue("#p-role")) === "Zz half typ" && await page.evaluate(() => document.activeElement.id === "p-role" && document.activeElement.selectionStart === 3) && await page.isEnabled("#panel-save"));
    await page.click("#panel-close"); await yes(page);
    await go(page, "#/devices"); await page.waitForSelector("#devices"); await page.click('#devices tr[data-id="12"] .dev-name'); await page.fill("#dev-input", "Zz half");
    const d = n("devices"), renames = n("device_rename"); await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await page.waitForFunction(() => !S.devices.busy); await page.waitForTimeout(50);
    check("reading the devices again keeps the name being typed, and saves nothing", n("devices") === d + 1 && (await page.inputValue("#dev-input")) === "Zz half" && await page.evaluate(() => document.activeElement.id === "dev-input") && n("device_rename") === renames);
    await page.press("#dev-input", "Escape");
    // a passcode on show is not touched by a reading
    await go(page, "#/people"); await openCard(page, "Zz Rita Rep"); await page.click("#pass-show"); await page.waitForSelector("#pass-out"); await idle(page);
    await page.click("#refresh"); await idle(page); await page.waitForTimeout(50);
    check("reading again leaves a passcode on show where it is, until it is hidden or the card is left", !!(await page.$("#pass-out")));
    await openCard(page, "Zz Lena Lead"); await openCard(page, "Zz Rita Rep");
    check("a passcode on show goes with the card", !(await page.$("#pass-out")) && !(await page.content()).includes("opal4821"));
    // another period, another kind: what stands there is marked until the answer comes
    await go(page, "#/logins"); await page.waitForSelector("#usage"); mock.delay.logins = 400;
    await page.selectOption("#l-days", "90"); await page.waitForSelector(".old-note");
    check("another period: the figures of the one before are marked, and said to be loading", /still the choice before/.test(await page.textContent(".old-note")) && !!(await page.$(".is-old #usage")));
    await page.waitForSelector(".old-note", { state: "detached" }); delete mock.delay.logins;
    check("another period: the mark goes with the answer", !(await page.$(".is-old")));
    await go(page, "#/notices"); await page.waitForSelector("#notices"); mock.delay.notices = 400;
    await page.selectOption("#n-kind", "new_device"); await page.waitForSelector(".old-note");
    check("another kind of notices: the same", !!(await page.$(".is-old #notices"))); delete mock.delay.notices;
    await page.waitForSelector(".old-note", { state: "detached" });
    check("reading: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("every width", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { lang });
      const rita = "/" + idOf("Zz Rita Rep"), bad = [];
      for (const [hash, wait] of [["#/people" + rita, "#person-panel"], ["#/people/new", "#p-name"], ["#/rights" + rita, "#rights-host"], ["#/devices", "#devices"], ["#/notices", "#notices"], ["#/logins", "#usage"]]) {
        await go(page, hash); await page.waitForSelector(wait);
        for (const w of [360, 390, 599, 600, 719, 720, 768, 899, 900, 1024, 1280, 1440, 1850]) {
          await page.setViewportSize({ width: w, height: 900 });
          const cut = await page.evaluate(() => [...document.querySelectorAll("#main *")].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && !n.closest(".table-wrap, .sr-only") && (r.right > innerWidth + 1 || r.left < -1 || (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== "visible" && !n.matches("input, select"))); }).length);
          const left = await page.evaluate(() => Math.round(Math.min(...[...document.querySelectorAll("#main .frame")].filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect().left))));
          // in the tables: no cell runs into the next one, no name stands letter under letter
          const cells = await page.evaluate(() => [...document.querySelectorAll("#main :is(th, td)")].filter((n) => n.scrollWidth > n.clientWidth + 1).length + [...document.querySelectorAll(".dev-name")].filter((n) => n.getBoundingClientRect().height > 80).length);
          if (cells) bad.push([hash, w, "cells", cells].join(" "));
          if (cut || !(await noHScroll(page)) || left !== (w < 900 ? 16 : 24)) bad.push([hash, w, cut, left].join(" "));
        }
      }
      check(lang + " 360 to 1850 px: nothing cut off or scrolled sideways, every screen in frames from the left edge", bad.length === 0, bad);
      check(lang + " widths: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("on paper", async () => {
    const { ctx, page } = await setup(browser, { width: 718, height: 1000 }, { hash: "#/people/" + idOf("Zz Rita Rep") });
    await page.click("#pass-show"); await page.waitForSelector("#pass-out"); await page.emulateMedia({ media: "print" });
    const shown = (...sels) => page.evaluate((ss) => ss.filter((s) => [...document.querySelectorAll(s)].some((n) => n.getClientRects().length)), sels);
    check("paper: People: the list, without bar, tabs, buttons, search, picker, card and passcode", (await shown(".kit-head", ".kit-tabs", ".btn", "#who-q", "#who", "#person-panel", "#pass-out", ".code", "#who-groups")).join() === "#who-groups");
    await page.evaluate(() => showCode("Zz", "zz-sample")); 
    check("paper: a passcode in its box is not printed", (await shown(".modal-wrap", ".code")).length === 0);
    await page.evaluate(() => document.querySelector("#code-ok").click());
    await go(page, "#/rights/" + idOf("Zz Rita Rep")); await page.waitForSelector("#rights-host");
    check("paper: Rights: this person's rights and the history, without the list", (await shown("#rights-host", "#rights-history", "#who-list", ".btn")).join() === "#rights-host,#rights-history");
    await go(page, "#/logins"); await page.waitForSelector("#usage");
    check("paper: Logins fits a sheet", await page.evaluate(() => { const r = document.querySelector("#usage").getBoundingClientRect(); return r.right <= innerWidth + 1; }));
    await ctx.close();
  });
};
