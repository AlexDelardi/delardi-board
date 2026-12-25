// The CRM's checks, the client's page: the head, the columns, the add row, the phone's bar, Russian.
// Run by qa/test.js: node qa/test.js overview
const { mock, PAGE_URL, check, setup, settled, drawerIdle, cardTab, noHScroll, norm, measure, CF, yes, no, cfInfo, kitQ } = require("./lib");

async function overviewSuite(browser) {
  const P = "overview: ", RICH = mock.RICH_ID, BARE = mock.BARE_ID;
  const open = async (page, id) => { await page.goto(PAGE_URL + "?season=off#" + id); await drawerIdle(page); await cardTab(page, "overview"); };
  const cols = (page) => page.$$eval("#drawer .ov > .ov-col", (ns) => [...new Set(ns.map((n) => Math.round(n.getBoundingClientRect().left)))].length);
  const docH = (page) => page.evaluate(() => document.documentElement.scrollHeight);
  // ---- no sideways scroll at 1440, 1280, 1024 and 390; three, three, three (a desk from 1024 since 24 Dec 2026, slice 6.5b) and one column
  for (const [w, h, touch, want] of [[1440, 900, false, 3], [1280, 800, false, 3], [1024, 768, true, 3], [390, 844, true, 1]]) {
    const { ctx, page, errors } = await setup(browser, { width: w, height: h }, touch ? { touch: true } : {});
    await settled(page);
    for (const id of [RICH, BARE]) {
      await open(page, id);
      check(P + w + "px " + id + ": the page does not scroll sideways", await noHScroll(page));
      const out = await page.$$eval("#drawer .drawer-head *, #drawer .drawer-body *", (ns) => ns.filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).map((n) => n.className || n.tagName).slice(0, 5));
      check(P + w + "px " + id + ": nothing reaches past the edge", out.length === 0, out.join(", "));
    }
    await open(page, RICH);
    check(P + w + "px: " + want + " column" + (want > 1 ? "s" : ""), (await cols(page)) === want, String(await cols(page)));
    const m = await measure(page, "#drawer");
    check(P + w + "px: every control on the rich page is at least 44 px", m.small.length === 0, m.small.join(", "));
    check(P + w + "px: no text under 12 px", m.tiny.length === 0, m.tiny.join(", "));
    const foot = await page.$("#drawer .drawer-foot");
    check(P + w + "px: " + (w > 720 ? "no bar at the bottom, the two buttons are in the head" : "a phone keeps its bar at the bottom"),
      w > 720 ? !foot && (await page.isVisible("#drawer .head-acts .log-contact")) && (await page.isVisible("#drawer .head-acts .add-note"))
        : !!foot && (await page.isVisible("#drawer .drawer-foot .log-contact")) && !(await page.$("#drawer .drawer-foot .add-note")) && (await page.isVisible("#drawer .head-acts .add-note")) && !(await page.$("#drawer .head-acts .log-contact")));
    check(P + w + "px: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- 1440 x 900: the Personal data band is a band under the three columns (slice 6.5: it was in the first column); 1000: two columns, the band under both
  {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 });
    await settled(page);
    await open(page, RICH);
    const band = await page.evaluate(() => { const b = document.querySelector("#drawer .personal").getBoundingClientRect(), o = document.querySelector("#drawer .ov").getBoundingClientRect(); return [Math.round(b.left), Math.round(b.width), Math.round(b.top - o.bottom), document.documentElement.clientWidth]; });
    check(P + "1440x900: the Personal data band takes the page's width, straight under the columns", band[0] === 0 && band[1] === band[3] && band[2] === 16, band.join("/"));
    // a note being typed while the window crosses 1024 px: the page is drawn again, the field keeps the focus and the caret
    await page.click("#drawer .head-acts .add-note"); await page.waitForSelector("#drawer .contact-log #note-text");
    await page.fill("#note-text", "Zz typed across the width");
    await page.evaluate(() => document.getElementById("note-text").setSelectionRange(3, 8));
    await page.setViewportSize({ width: 1000, height: 768 }); await page.waitForFunction(() => document.querySelector("#drawer .ov.cols-2"));
    const kept = await page.evaluate(() => { const a = document.activeElement; return [a && a.id, a && a.value, a && a.selectionStart, a && a.selectionEnd]; });
    check(P + "crossing 1024 px with a note open: the field keeps the focus, the words and the caret", JSON.stringify(kept) === JSON.stringify(["note-text", "Zz typed across the width", 3, 8]), JSON.stringify(kept));
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForFunction(() => document.querySelector("#drawer .ov.cols-3"));
    check(P + "and back across it", (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "note-text");
    await page.fill("#note-text", "");
    await page.click('#drawer form.editor button:has-text("Cancel")');
    if (await page.waitForSelector(CF, { timeout: 500 }).catch(() => null)) await yes(page);
    await page.waitForSelector("#drawer #note-text", { state: "detached" });
    await page.setViewportSize({ width: 1000, height: 768 }); await page.waitForFunction(() => document.querySelector("#drawer .ov.cols-2"));
    const blocks = await page.$$eval("#drawer .ov > .ov-col", (cs) => cs.map((c) => [...c.children].map((k) => k.querySelector("h3").textContent).join("+")).join(" | "));
    check(P + "1000: Client beside Purchases and the notes, Personal data under both", blocks === "Client | Purchases+Notes and contacts" && (await page.$$("#drawer .drawer-body > .ov + .personal")).length === 1, blocks);
    check(P + "1440/1000: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- 1280 x 800: the rich record in two screens, the bare one in one; the composition
  {
    const { ctx, page, calls, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await open(page, RICH);
    const hRich = await docH(page);
    check(P + "1280x800: the richest record's Overview fits two screens (it was 4.2; 1.3 before the band of slice 6.5)", hRich <= 800 * 2, String(hRich));
    const head = await page.evaluate(() => { const f = [...document.querySelectorAll("#drawer .head-figs .fig")], n = document.querySelector("#drawer .head-figs .fig-n"), cs = getComputedStyle(n);
      return { labels: f.map((x) => x.querySelector("dt").textContent), values: f.map((x) => x.querySelector(".fig-n").textContent), serif: /Palatino/.test(cs.fontFamily), weight: cs.fontWeight, size: parseFloat(cs.fontSize),
        h: Math.round(document.querySelector("#drawer .drawer-head").getBoundingClientRect().height) }; });
    check(P + "the head's figures: lifetime spend, visits, last visit, birthday", head.labels.join("|") === "Lifetime spend, so'm|Visits · segment|Last visit|Birthday" && /^474\s850\s000$/.test(head.values[0]) && head.values[1] === "7 · Champion"
      && head.values[2] === "21 Nov 2026" && head.values[3] === "27 Dec", JSON.stringify(head));
    check(P + "the figures are in the serif face, not bold, 28 px", head.serif && head.weight === "400" && head.size >= 28 && head.size <= 34, JSON.stringify(head));
    check(P + "the head is one compact band", head.h <= 225, String(head.h));
    const acts = await page.$$eval("#drawer .head-acts a", (as) => as.map((a) => a.getAttribute("href")));
    check(P + "Call, Telegram and WhatsApp in the head act on the first number", JSON.stringify(acts) === JSON.stringify(["tel:+998901239901", "https://t.me/+998901239901", "https://wa.me/998901239901"]), acts.join("|"));
    const bars = await page.$$eval("#drawer .brand-bars li", (ns) => ns.map((n) => n.querySelector(".bn").textContent + " " + n.querySelector(".amt").textContent.replace(/\s/g, " ") + " " + n.querySelector(".bar i").style.width));
    check(P + "brands bought: ranked and sized by the whole amount beside them", JSON.stringify(bars) === JSON.stringify(["Bulgari 199 500 000 100%", "Messika 149 965 000 75%", "Hublot 93 605 000 47%", "Zz Atelier 31 780 000 16%"]), bars.join("|"));
    const barAmts = await page.$$eval("#drawer .brand-bars li", (ns) => ns.map((n) => [Number(n.querySelector(".amt").textContent.replace(/\D/g, "")), parseFloat(n.querySelector(".bar i").style.width)]));
    check(P + "no bar is longer than one beside a larger amount", barAmts.every((x, i) => i === 0 || (x[0] <= barAmts[i - 1][0] && x[1] <= barAmts[i - 1][1])), JSON.stringify(barAmts));
    // the headings read only their names: what sits beside one is its neighbour
    const heads = await page.$$eval("#drawer .ov .phead", (ns) => ns.map((n) => n.querySelector("h3").textContent + ">" + [...n.children].filter((k) => k.tagName !== "H3").map((k) => k.textContent.replace(/\s+/g, " ")).join("+")));
    check(P + "each block's heading holds only its name; the count and the link to the full record are beside it", JSON.stringify(heads) === JSON.stringify(["Client>Full record", "Purchases>9 lines · 474 850 000 so'm", "Notes and contacts>"]), heads.join("|"));
    const sw = await page.$eval("#drawer .ov-more .ov-more-btn", (b) => { const r = b.getBoundingClientRect(), f = b.closest(".frame"); return [Math.round(r.height), getComputedStyle(f).borderTopWidth, Math.round(f.getBoundingClientRect().height), b.querySelector(".t").textContent + b.querySelector(".car").textContent, b.getAttribute("aria-controls")]; });
    check(P + "Full record is a frame closed to its heading, a button of 44 px (▾), naming nothing it does not show yet", sw[0] >= 44 && sw[1] === "3px" && sw[2] <= 64 && sw[3] === "Full record▾" && sw[4] === null, JSON.stringify(sw));
    const barCss = await page.$eval("#drawer .brand-bars .bar", (b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b.firstChild).backgroundColor, b.getBoundingClientRect().height]);
    check(P + "the bars are navy on mist, thin", barCss[0] === "rgb(211, 220, 233)" && barCss[1] === "rgb(8, 41, 102)" && barCss[2] <= 4, barCss.join("|"));
    check(P + "the latest five purchases, then a link to all nine", (await page.$$("#drawer .ov-lines li")).length === 5 && norm(await page.textContent('#drawer [data-act="all-purchases"]')).startsWith("All 9 purchases"));
    const tl = await page.$$eval("#drawer .timeline li", (ls) => ls.map((l) => l.className + ":" + l.querySelector(".cl1 .on").textContent));
    check(P + "notes and contacts are one line of time, the newest first, five of them", JSON.stringify(tl) === JSON.stringify(["note:11 Dec 2026", "contact:9 Dec 2026", "contact:21 Nov 2026", "note:3 Nov 2026", "contact:18 Oct 2026"]), tl.join("|"));   // the note was written on 2 Nov at 19:05 UTC: 3 Nov, 00:05 in Tashkent
    await page.click("#drawer .contact-log .show-all");
    check(P + "Show all gives the eight", (await page.$$("#drawer .timeline li")).length === 8);
    await page.click("#drawer .contact-log .show-all");
    const groups = await page.$$eval("#drawer .personal .pgroup", (ns) => ns.map((n) => n.dataset.group));
    check(P + "personal data: the five filled groups side by side, no row of add buttons", groups.join() === "sizes,prefs,dates,address,about" && !(await page.$("#drawer .personal .ov-add"))
      && (await page.$$eval("#drawer .personal .pgroup", (ns) => new Set(ns.map((n) => Math.round(n.getBoundingClientRect().top))).size)) === 1, groups.join());
    const client = norm(await page.textContent("#drawer .ov-client"));
    check(P + "the Client block: both numbers with their sources, owner, last contact, Telegram in brief", /\+998 90 123 99 01/.test(client) && /confirmed · Colibri · questionnaire/.test(client) && /\+998 93 123 99 02/.test(client)
      && /Owner\s*Zz Rep A\./.test(client) && /Last contact\s*9 Dec 2026/.test(client) && /VIP buyer · Russian/.test(client) && /148 in · 173 out/.test(client) && /Missed requests\s*1 open/.test(client), client.slice(0, 300));
    check(P + "the long sections are closed until asked for", !(await page.$("#drawer #ov-more")) && !/Sales people seen/.test(await page.textContent("#drawer .drawer-body")));
    await page.click("#drawer .ov-more-btn");
    const more = norm(await page.textContent("#drawer #ov-more"));
    check(P + "Full record opens the commercial figures, contact, the questionnaire and the Telegram summary", /Sales people seen/.test(more) && /Do not contact/.test(more) && /Questionnaire/i.test(more) && /Mailings received/.test(more)
      && (await page.getAttribute("#drawer .ov-more-btn", "aria-expanded")) === "true" && (await page.isVisible('#drawer #ov-more button:has-text("Change owner")')));
    const swOpen = await page.evaluate(() => { const b = document.querySelector("#drawer .ov-more-btn"); return [document.activeElement === b, b.getAttribute("aria-controls"), !!document.getElementById("ov-more"), b.querySelector(".t").textContent + b.querySelector(".car").textContent]; });
    check(P + "open: the button keeps the focus, shows ▴ and names what it opened", swOpen[0] && swOpen[1] === "ov-more" && swOpen[2] && swOpen[3] === "Full record▴", JSON.stringify(swOpen));
    await page.keyboard.press("Enter");
    check(P + "and closes them again, from the keyboard, the focus still on the button", !(await page.$("#drawer #ov-more"))
      && (await page.evaluate(() => { const b = document.querySelector("#drawer .ov-more-btn"); return document.activeElement === b && !b.hasAttribute("aria-controls"); })));
    // the links to the other tabs
    await page.click('#drawer [data-act="all-purchases"]');
    check(P + "\"All 9 purchases\" opens the Purchases tab", (await page.evaluate(() => S.cardTab)) === "purchases" && (await page.$$("#drawer .lines tbody tr")).length >= 9);
    await cardTab(page, "overview");
    await page.click('#drawer [data-act="all-history"]');
    check(P + "\"All history\" opens the History tab", (await page.evaluate(() => S.cardTab)) === "history" && (await page.isVisible("#drawer .events")));
    await cardTab(page, "overview");
    // the eye: amounts and the middle of the numbers hidden, in the head too
    await page.evaluate(() => toggleDiscreet());
    check(P + "hide amounts: the head's spend, the brand sums and the lines show dots; the numbers are masked", (await page.textContent("#drawer .head-figs .fig-n")) === "•••"
      && (await page.$$eval("#drawer .brand-bars .amt, #drawer .ov-lines .amt", (ns) => ns.every((n) => n.textContent === "•••"))) && /•/.test(await page.textContent("#drawer .ph-num")));
    const barsHidden = await page.$$eval("#drawer .brand-bars li", (ns) => ns.map((n) => n.querySelector(".bn").textContent + " " + n.querySelector(".n").textContent + " " + n.querySelector(".bar i").style.width));
    check(P + "hide amounts: the bars and the order follow the number of lines, so they give no amount away", JSON.stringify(barsHidden) === JSON.stringify(["Messika ×4 100%", "Bulgari ×2 50%", "Zz Atelier ×2 50%", "Hublot ×1 25%"]), barsHidden.join("|"));
    await page.evaluate(() => toggleDiscreet());
    // ---- the actions in the head: a note, saved from the Overview
    await page.click("#drawer .head-acts .add-note"); await page.waitForSelector("#drawer .contact-log #note-text");
    check(P + "Add note opens the note in \"Notes and contacts\", on the Overview", (await page.evaluate(() => S.cardTab)) === "overview" && (await page.evaluate(() => document.activeElement.id)) === "note-text");
    await page.fill("#note-text", "Zz a note from the head");
    await page.click("#card-back");
    check(P + "Back with the note typed asks \"Leave without saving?\"", kitQ(await cfInfo(page)));
    await no(page);
    check(P + "Stay keeps the note", (await page.inputValue("#note-text")) === "Zz a note from the head" && (await page.evaluate(() => S.cardId)) === RICH);
    await page.click('#drawer .contact-log form button[type="submit"]'); await page.waitForSelector("#drawer #note-text", { state: "detached" }); await drawerIdle(page);
    check(P + "the note is saved and leads the line of time", calls.some((c) => c.action === "add_note" && c.note === "Zz a note from the head")
      && /Zz a note from the head/.test(await page.textContent("#drawer .timeline li:first-child")) && (await page.evaluate(() => S.cardTab)) === "overview");
    // ---- a contact, from the head
    await page.click("#drawer .head-acts .log-contact"); await page.waitForSelector("#drawer .contact-log #ct-on");
    await page.check('#drawer input[name="ct-ch"][value="call"]'); await page.fill("#ct-note", "Zz called from the head");
    await page.click('#drawer .contact-log form button[type="submit"]'); await page.waitForSelector("#drawer #ct-on", { state: "detached" }); await drawerIdle(page);
    check(P + "Log contact saves a contact", calls.some((c) => c.action === "contact_add" && c.channel === "call" && c.note === "Zz called from the head") && /Zz called from the head/.test(await page.textContent("#drawer .timeline")));
    // from another tab the note opens on History, as before
    await cardTab(page, "purchases");
    await page.click("#drawer .head-acts .add-note"); await page.waitForSelector("#note-text");
    check(P + "from Purchases, Add note opens on History", (await page.evaluate(() => S.cardTab)) === "history");
    await page.click('#drawer form.editor button:has-text("Cancel")');
    // ---- the bare record: one row of add buttons, nothing empty in a row of its own
    await open(page, BARE);
    const hBare = await docH(page);
    check(P + "1280x800: the bare record fits one screen (it was 2.1)", hBare <= 800, String(hBare));
    const adds = await page.$$eval("#drawer .personal .ov-add button", (bs) => bs.map((b) => b.textContent.replace(/\s+/g, " ").trim()));
    const addRow = await page.$$eval("#drawer .personal .ov-add button", (bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size);
    check(P + "the empty personal groups are one row of add buttons", JSON.stringify(adds) === JSON.stringify(["+Sizes", "+Preferences", "+Important date", "+Address", "+About the client"]) && addRow === 1
      && (await page.$$("#drawer .personal .ov-add")).length === 1 && !(await page.$("#drawer .personal .pgroup")), adds.join("|"));
    const bodyText = await page.textContent("#drawer .drawer-body");
    check(P + "no \"Not recorded yet\", no \"No dates yet\"", !/Not recorded yet|No dates yet/.test(bodyText));
    const wide = await page.$$eval("#drawer .drawer-body p.muted", (ps) => ps.filter((x) => x.getBoundingClientRect().width > innerWidth * 0.6).map((x) => x.textContent));
    check(P + "no empty state takes the page's width", wide.length === 0, wide.join("|"));
    const bareFigs = await page.$$eval("#drawer .head-figs dt", (ns) => ns.map((n) => n.textContent));
    check(P + "a prospect's figures: on file since, last contact, birthday", bareFigs.join("|") === "On file since|Last contact|Birthday", bareFigs.join("|"));
    // an add button opens its form in the block; saving turns the button into a cell
    await page.click('#drawer .personal [data-act="edit-sizes"]'); await page.waitForSelector('#drawer .personal form[data-form="sizes"]');
    check(P + "an add button opens its form in the Personal data block, the cursor in it", (await page.evaluate(() => S.edit && S.edit.kind + ":" + S.edit.group)) === "personal:sizes"
      && (await page.evaluate(() => !!document.activeElement.closest('form[data-form="sizes"]'))));
    await page.click('#drawer .personal form[data-form="sizes"] button:has-text("Cancel")'); await page.waitForSelector("#drawer #ps-wrist", { state: "detached" });
    check(P + "Cancel puts the row of buttons back", (await page.$$("#drawer .personal .ov-add button")).length === 5);
    await page.click('#drawer .personal [data-act="edit-sizes"]'); await page.waitForSelector('#drawer .personal form[data-form="sizes"]');
    await page.fill("#ps-wrist", "16");
    await page.click('#drawer .personal form[data-form="sizes"] button[type="submit"]'); await page.waitForSelector("#drawer #ps-wrist", { state: "detached" }); await drawerIdle(page);
    const after = await page.$$eval("#drawer .personal .ov-add button", (bs) => bs.length);
    check(P + "the size saved is a cell, with Edit; four add buttons are left", calls.some((c) => c.action === "personal_set" && c.group === "sizes" && c.values.wrist_cm === 16)
      && /Wrist 16 cm/.test(await page.textContent('#drawer .personal .pgroup[data-group="sizes"]')) && after === 4 && (await page.isVisible('#drawer .pgroup[data-group="sizes"] [data-act="edit-sizes"]')));
    check(P + "no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- a viewer: the page reads the same, with nothing to press but Call and the links
  {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "viewer" });
    await settled(page);
    await open(page, RICH);
    check(P + "viewer: the contact buttons stay; no Log contact, no Add note, no Edit, no add row, no bar", (await page.$$("#drawer .head-acts a")).length === 3 && !(await page.$("#drawer .log-contact")) && !(await page.$("#drawer .add-note"))
      && !(await page.$("#drawer .row-edit")) && !(await page.$("#drawer .ov-add")) && !(await page.$("#drawer .dt-x")) && !(await page.$("#drawer .drawer-foot")));
    check(P + "viewer: the figures and the columns are there", (await page.$$("#drawer .head-figs .fig")).length === 4 && (await cols(page)) === 3 && (await page.$$("#drawer .personal .pgroup")).length === 5);
    // a long "About the client" is cut with "Show all" under it, which a viewer can press too (Codex, PR 94)
    check(P + "viewer: a text that fits has no Show all", (await page.$$("#drawer .pt-more:not([hidden])")).length === 0);
    await page.addStyleTag({ content: ".pgrid .ptext:not(.open){-webkit-line-clamp:1 !important}" });
    await open(page, "DLD-0902"); await open(page, RICH);
    await page.waitForSelector('#drawer .pt-more[data-more="about"]:not([hidden])');
    const cut = await page.evaluate(() => { const t = document.querySelector('#drawer .pt-more[data-more="about"]').previousElementSibling; return t.scrollHeight > t.clientHeight + 1; });
    await page.click('#drawer .pt-more[data-more="about"]');
    const whole = await page.evaluate(() => { const b = document.querySelector('#drawer .pt-more[data-more="about"]'), t = b.previousElementSibling; return { all: t.scrollHeight <= t.clientHeight + 1, exp: b.getAttribute("aria-expanded"), txt: b.textContent, h: b.getBoundingClientRect().height }; });
    check(P + "viewer: a cut text opens whole with Show all, 44 px", cut && whole.all && whole.exp === "true" && whole.txt === "Show fewer" && whole.h >= 44, JSON.stringify(whole));
    await open(page, "DLD-0008");
    check(P + "viewer: a related party is said in the Client block (the head holds one state)", /Related party\s*Yes/.test(norm(await page.textContent("#drawer .ov-client"))));
    await open(page, "DLD-0006");
    check(P + "the do-not-contact banner leads the Overview, the chip is in the head", (await page.isVisible("#drawer .drawer-body > .dnc-banner")) && /Do not contact/.test(await page.textContent("#drawer .drawer-head .chips"))
      && (await page.$eval("#drawer .drawer-body", (b) => b.firstElementChild.classList.contains("dnc-banner"))));
    check(P + "viewer: nothing on file, so no empty Personal data block", !(await page.$("#drawer .personal")));
    check(P + "viewer: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- a client marked do-not-contact: no Call / Telegram / WhatsApp on the page; the banner, Log contact and Add note stay
  {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const reach = () => page.evaluate(() => ({ head: [...document.querySelectorAll("#drawer .head-acts a")].map((a) => a.textContent).join("|"), second: document.querySelectorAll("#drawer .ov-row.phones .ph-acts a").length,
      notes: [...document.querySelectorAll("#drawer .head-acts .note-acts .btn")].map((b) => b.textContent).join("|"), banner: !!document.querySelector("#drawer .drawer-body > .dnc-banner"),
      nums: document.querySelectorAll("#drawer .ov-row.phones .ph-num").length, links: [...document.querySelectorAll("#drawer .drawer-head a, #drawer .ov a")].filter((a) => /t\.me|wa\.me/.test(a.href)).length }));
    await open(page, "DLD-0006");
    let r = await reach();
    check(P + "do-not-contact: no Call, Telegram or WhatsApp in the head; the banner, Log contact and Add note stay", r.head === "" && r.links === 0 && r.banner && r.notes === "Add note|Log contact" && r.nums >= 1, JSON.stringify(r));
    await page.evaluate(() => setLang("ru")); await drawerIdle(page);
    r = await reach();
    check(P + "do-not-contact, in Russian: the same", r.head === "" && r.links === 0 && r.banner && r.notes === "Добавить заметку|Отметить контакт", JSON.stringify(r));
    await page.evaluate(() => setLang("en")); await drawerIdle(page);
    // the rich record has a second number with its own two quiet links: marked, they go too; unmarked, all come back
    await open(page, RICH);
    r = await reach();
    check(P + "not marked: the three buttons in the head and the second number's two links", r.head === "Call|Telegram|WhatsApp" && r.second === 2 && !r.banner, JSON.stringify(r));
    await page.evaluate(() => { S.card.client.do_not_contact = true; renderDrawer(); });
    r = await reach();
    check(P + "marked: the head's three and the second number's links are gone, both numbers still shown", r.head === "" && r.second === 0 && r.links === 0 && r.nums === 2 && r.banner && r.notes === "Add note|Log contact", JSON.stringify(r));
    await page.evaluate(() => { S.card.client.do_not_contact = false; renderDrawer(); });
    r = await reach();
    check(P + "the mark taken off: they are back", r.head === "Call|Telegram|WhatsApp" && r.second === 2, JSON.stringify(r));
    check(P + "do-not-contact: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- a phone, in Russian: the bar at the bottom, the forms as panels, one column, shorter than it was
  {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await settled(page);
    await page.evaluate(() => setLang("ru"));
    await open(page, RICH);
    const ru = await page.evaluate(() => ({ figs: [...document.querySelectorAll("#drawer .head-figs dt")].map((n) => n.textContent).join("|"),
      heads: [...document.querySelectorAll("#drawer .ov .phead > h3, #drawer .personal > h3")].map((n) => n.textContent).join("|"),
      foot: [...document.querySelectorAll("#drawer .drawer-foot .btn")].map((n) => n.textContent.replace(/\s+/g, " ").trim()).join("|"),
      acts: [...document.querySelectorAll("#drawer .head-acts .btn")].map((n) => n.textContent).join("|"), more: document.querySelector("#drawer .ov-more-btn .t").textContent }));
    check(P + "ru 390: the figures, the blocks, the bar and the contact buttons in Russian", ru.figs === "Покупки за всё время, сум|Визиты · сегмент|Последний визит|День рождения" && ru.heads === "Клиент|Покупки|Заметки и контакты|Личные данные"
      && ru.foot === "Позвонить|Telegram|Отметить контакт" && ru.acts === "WhatsApp|Добавить заметку" && ru.more === "Вся запись", JSON.stringify(ru));
    const latin = await page.evaluate(() => [...document.querySelectorAll("#drawer .drawer-head dt, #drawer .phead > h3, #drawer .ov-row > dt, #drawer .pgroup > dt, #drawer .linkish, #drawer .drawer-foot .btn, #drawer .ov-more-btn .t")]
      .map((n) => n.textContent.trim()).filter((t) => /[A-Za-z]{3}/.test(t.replace(/so'm/g, "")) && !/Telegram|WhatsApp/.test(t)));   // the currency
    check(P + "ru 390: no label left in English", latin.length === 0, latin.join("|"));
    const bar = await page.evaluate(() => { const f = document.querySelector("#drawer .drawer-foot"), r = f.getBoundingClientRect(); return { pos: getComputedStyle(f).position, bottom: Math.round(r.bottom), vh: innerHeight, w: Math.round(r.width) }; });
    check(P + "ru 390: the bar is pinned to the bottom, full width", bar.pos === "sticky" && Math.abs(bar.bottom - bar.vh) <= 1 && bar.w === 390, JSON.stringify(bar));
    check(P + "ru 390: the page does not scroll sideways", await noHScroll(page));
    const cut = await page.$$eval("#drawer .ov-lines .item, #drawer .ov-lines .fsub", (ns) => ns.filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).map((n) => n.textContent));
    const twoLines = await page.$$eval("#drawer .ov-lines .item", (ns) => Math.max(...ns.map((n) => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)))));
    check(P + "ru 390: no purchase name is cut short (none ending in an ellipsis)", cut.length === 0 && twoLines >= 2, cut.join("|") + " " + twoLines);
    // the three Russian labels fit their parts of the bar, at 390 and at 360 px
    const fits = () => page.$$eval("#drawer .drawer-foot .btn", (bs) => bs.map((b) => { const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), x = b.getBoundingClientRect();
      return t.left >= x.left + 2 && t.right <= x.right - 2 && x.height >= 44; }));
    const f390 = await fits();
    await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(150);
    const f360 = await fits();
    check(P + "ru: the bar's three labels fit their buttons at 390 and 360 px", f390.length === 3 && f390.every(Boolean) && f360.every(Boolean) && (await noHScroll(page)), JSON.stringify([f390, f360]));
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(150);
    check(P + "ru 390: the rich record is well under the old page's height", (await docH(page)) <= 844 * 4, String(await docH(page)));
    await page.click("#drawer .head-acts .add-note"); await page.waitForSelector("#drawer .sheet #note-text");
    check(P + "ru 390: Add note opens the panel from the bottom, and the bar steps aside", (await page.isVisible("#drawer .sheet")) && !(await page.$("#drawer .drawer-foot")));
    await page.click("#drawer .sheet .sheet-head .close"); await page.waitForSelector("#drawer .sheet", { state: "detached" });
    await open(page, BARE);
    await page.click('#drawer .personal [data-act="edit-about"]'); await page.waitForSelector("#drawer .sheet #pt-text");
    check(P + "ru 390: an add button opens its form as a panel", (await page.textContent("#drawer .sheet #sheet-title")) === "О клиенте");
    await page.click("#drawer .sheet .sheet-head .close"); await page.waitForSelector("#drawer .sheet", { state: "detached" });
    check(P + "ru 390: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- an iPad upright, in Russian: two columns, the head's buttons with their whole words on one row
  {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 }, { touch: true });
    await settled(page);
    await page.evaluate(() => setLang("ru"));
    await open(page, RICH);
    const rows = await page.$$eval("#drawer .head-acts .btn", (bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size);
    check(P + "ru 768: two columns, no sideways scroll, the five head buttons on one row", (await cols(page)) === 2 && (await noHScroll(page)) && rows === 1, String(rows));
    check(P + "ru 768: the buttons say their whole names", (await page.textContent("#drawer .head-acts .add-note")) === "Добавить заметку" && (await page.textContent("#drawer .head-acts .log-contact")) === "Отметить контакт");
    const m = await measure(page, "#drawer");
    check(P + "ru 768: every control at least 44 px, no text under 12 px", m.small.length === 0 && m.tiny.length === 0, m.small.concat(m.tiny).join(", "));
    check(P + "ru 768: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
}

module.exports = async (run, browser) => {
  await run("overview", () => overviewSuite(browser));
};
