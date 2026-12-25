// The CRM's checks, the Cockpit and Insights in the look of guideline v4 (slice 6.5b): every figure as it was, frames and
// kit tables at every width, the house colours, marks a finger can hit, every press that opens a list.
// Run by qa/test.js: node qa/test.js views
// qa/views-figures.json holds every text with a figure on both screens, taken from the page as it was before the new look
// (cbfd5bf), on the whole stand-in (mock.handleFull). Since then changed by hand, as named: the playbook's "Advisor" is
// "Sales rep", May on the axis is "май", the sentence above the dates is new (24 Dec 2026). The same day the stand-in's
// Cockpit got one person per reference; the old page (e6ebfad) was read again on it: every figure is the same, only these
// words and the way dates are written differ. It is evidence, not a snapshot to refresh: WRITE_FIGURES=<file> writes what the built page shows to another file, to compare. qa/views-presses.json is the same for the presses of Insights: what
// each asks of the list of clients (WRITE_PRESSES=<file>).
const { fs, path, mock, check, setup, norm } = require("./lib");

const FIGURES = path.join(__dirname, "views-figures.json");
const PRESSES = path.join(__dirname, "views-presses.json");
const VIEWS = [["cockpit", { pass: "rep" }], ["insights", {}]];
const HOST = { cockpit: "#cockpit-host", insights: "#ins-host" };

// The page on the whole stand-in: more dates, clients and charts than a day in the shop has.
async function full(browser, viewport, opts) {
  const s = await setup(browser, viewport, { ...opts, login: false });
  await s.page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", (route) => {
    const body = JSON.parse(route.request().postData() || "{}"), [status, data] = mock.handleFull(body);
    s.calls.push(body);
    route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
  });
  await s.page.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }, ["crm_session", JSON.stringify(mock.signIn(opts.pass || "demo"))]);
  await s.page.reload();
  await s.page.waitForSelector(HOST[opts.view] + "[aria-busy=false] .icard");
  return s;
}
const speak = async (page, view, lang) => { await page.evaluate((l) => setLang(l), lang); await page.waitForSelector(HOST[view] + "[aria-busy=false] .icard"); };

// Every text of the screen, by the card it is in: a figure keeps its card, its row and its column. Reads the page before the
// new look and after it alike.
const texts = (page, host) => page.evaluate((host) => {
  const n = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const leaves = (el) => { const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (n(w.currentNode.data)) out.push(n(w.currentNode.data)); return out; };
  const all = (el) => n(leaves(el).join(" ")), out = {};
  const put = (where, what) => { (out[where] ??= []).push(what); };
  for (const t of document.querySelectorAll(host + " .stat")) put("figures", ["label", "val", "sub"].map((c) => all(t.querySelector("." + c) || document.createElement("i"))).join(" | "));
  for (const p of document.querySelectorAll(host + " .ins-meta")) put("figures", all(p).replace(/, \d\d:\d\d$/, ""));   // the hour is the reader's own
  for (const c of document.querySelectorAll(host + " .icard")) {
    const card = all(c.querySelector("h3"));
    for (const p of c.querySelectorAll(".isub, .lede, .note, .banner, .ck-more, .ih4, .pairs li, .btn, option, .empty-line")) put(card, "said: " + all(p));
    for (const m of c.querySelectorAll("[data-tip-v]")) if (!m.querySelector("[data-tip-v]")) put(card, "mark: " + n(m.dataset.tipL) + " = " + m.dataset.tipV.split("\n").map(n).join(" / "));
    for (const m of c.querySelectorAll(".heat, .tot")) put(card, "cell: " + m.getAttribute("aria-label") + " = " + all(m));
    for (const m of c.querySelectorAll(".hbar")) put(card, "bar: " + leaves(m).join(" = "));
    for (const g of c.querySelectorAll(".cols")) { const names = [...g.querySelectorAll(".xaxis span, .xl")]; [...g.querySelectorAll(".col")].forEach((m, i) => put(card, "column: " + all(names[i]) + " = " + all(m.querySelector(".cap")))); }
    for (const t of c.querySelectorAll("table")) {
      if (t.querySelector(".heat")) continue;
      const heads = [...t.tHead.rows[0].cells].map(all);
      for (const r of t.tBodies[0].rows) {
        const cells = [...r.cells], lead = cells.find((x) => x.querySelector(".nm, .sn") && x.scope === "row") || cells.find((x) => x.querySelector(".sn")) || (cells.length > 2 && cells.find((x) => x.querySelector(".id"))) || cells[0];
        const rank = cells.find((x) => heads[x.cellIndex] === "#"), own = lead.querySelector(".rank");
        const name = (rank ? all(rank) + " " : "") + all(lead), of = heads[lead.cellIndex];
        for (const x of cells) if (x !== lead && x !== rank) put(card, "row: " + of + " " + name + ": " + heads[x.cellIndex] + " = " + all(x));
        if (own && !/^\d+$/.test(all(own))) put(card, "a rank that is no number: " + all(own));
      }
    }
  }
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}, host);

// What each press on Insights asks of the list, by card: the filters and the chip. Every row, mark, figure and button is pressed.
const presses = (page) => page.evaluate(() => {
  const load = loadList, out = {}, n = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const find = () => [...document.querySelectorAll("#ins-host :is(.stat, .icard button, .icard tbody tr)")].filter((x) => !x.querySelector("button") && !x.matches("[data-act]"));   // the download asks no list (qa/export.js)
  loadList = () => {};
  for (let i = 0, all = find().length; i < all; i++) {
    const x = find()[i], c = x.closest(".icard"), card = c ? n(c.querySelector("h3").textContent) : "figures", was = S.f;
    S.f = null; x.click();
    if (S.f) { const { multi, sort, drill, ...f } = S.f; (out[card] ??= new Set()).add(JSON.stringify({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v && v !== "all")), ...drill })); }
    S.f = was; if (S.cardId) S.cardId = null; S.view = "insights"; renderAll();
  }
  loadList = load;
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
});

// What is wrong with the look of a screen at the width it stands at: a list of words, empty when all is well.
const HOUSE = { "#082966": "navy", "#001a4a": "navy-deep", "#5b6478": "slate", "#8fa8cc": "sky", "#d3dce9": "mist", "#eef1f7": "card", "#ffffff": "white" };
const faults = (page, host) => page.evaluate(([host, HOUSE]) => {
  const root = document.querySelector(host), bad = new Set(), seen = { text: 0, cells: 0, presses: 0, tables: 0, folded: 0, pairs: 0 };
  const drawn = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !e.closest(".sr-only");
  const rgba = (c) => { const m = (c.match(/[\d.]+/g) || []).map(Number); return { rgb: m.slice(0, 3), a: m.length > 3 ? m[3] : 1 }; };
  const hex = (c) => "#" + c.rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
  const lum = (c) => { const [r, g, b] = c.rgb.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const ground = (e) => { for (let n = e; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c.a > .99) return c; } return rgba("rgb(255,255,255)"); };
  const name = (e) => (e.id ? "#" + e.id : e.tagName.toLowerCase() + "." + String(e.className).split(" ").join(".")) + " “" + e.textContent.trim().slice(0, 24) + "”";
  for (const e of [root, ...root.querySelectorAll("*")]) {
    if (!drawn(e) || e.tagName === "OPTION") continue;
    const c = getComputedStyle(e);
    const used = [["background", c.backgroundColor, true], ["text", c.color, [...e.childNodes].some((t) => t.nodeType === 3 && t.data.trim())], ...["Top", "Right", "Bottom", "Left"].map((s) => ["line", c["border" + s + "Color"], parseFloat(c["border" + s + "Width"]) > 0])];
    for (const [what, v, on] of used) { const x = rgba(v); if (on && x.a > 0 && !HOUSE[hex(x)]) bad.add(what + " in a colour not of the house, " + v + ": " + name(e)); }
    if (c.backgroundImage !== "none" && e.tagName !== "SELECT") bad.add("a picture or gradient: " + name(e));
    if (parseFloat(c.borderTopLeftRadius) > 0) bad.add("round: " + name(e));
    if (c.boxShadow !== "none") bad.add("a shadow: " + name(e));
    if (c.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1) bad.add("cut with …: " + name(e));
    if (used[1][2]) {
      seen.text++;
      const a = lum(rgba(c.color)), b = lum(ground(e)), r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      if (r < 4.5) bad.add("contrast " + r.toFixed(2) + ": " + name(e));
      if (parseFloat(c.fontSize) < 11) bad.add("text of " + c.fontSize + ": " + name(e));
    }
    if (e.matches("button, select, summary, tr[tabindex], .hbar, .col")) {
      seen.presses++;
      const r = e.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5) bad.add("a press of " + r.width.toFixed(0) + "×" + r.height.toFixed(0) + ": " + name(e));
    }
  }
  if (document.documentElement.scrollWidth > innerWidth) bad.add("the page scrolls sideways");
  for (const c of root.querySelectorAll(".heatgrid td")) { seen.cells++; if (!c.matches(".none") && !/^\d+$/.test((c.querySelector("b") || c).textContent)) bad.add("a cell with no number: " + name(c)); }
  // cards: every one a frame; two on one line only where each table in them stands whole
  const cards = [...root.querySelectorAll(".icard")];
  for (const c of cards) if (!c.matches(".frame")) bad.add("not a frame: " + name(c));
  const fold = (c) => [...c.querySelectorAll("table")].filter(drawn).some((t) => getComputedStyle(t.tHead).display === "none" || getComputedStyle(t.tBodies[0].rows[0]).display !== "table-row");
  for (const c of cards) for (const t of [...c.querySelectorAll("table")].filter(drawn)) {
    seen.tables++;
    if (fold(c)) { seen.folded++; continue; }
    if (hex(rgba(getComputedStyle(t.tHead.rows[0].cells[0]).backgroundColor)) !== "#d3dce9" && hex(ground(t.tHead.rows[0].cells[0])) !== "#d3dce9") bad.add("a head that is not mist: " + name(t.tHead));
    const from = (x) => x.getBoundingClientRect().left + parseFloat(getComputedStyle(x).paddingLeft);
    if (Math.abs(from(t.tHead.rows[0].cells[0]) - from(t.tBodies[0].rows[0].cells[0])) > 1) bad.add("a head not over its column: " + name(t.tHead));
    const second = t.tBodies[0].rows[1];
    if (second && !t.matches(".heatgrid") && hex(ground(second.cells[0])) !== "#eef1f7") bad.add("a second row without its tint: " + name(second));
  }
  cards.forEach((c, i) => cards.slice(i + 1).forEach((d) => { const a = c.getBoundingClientRect(), b = d.getBoundingClientRect(); if (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < 1) return; seen.pairs++; for (const x of [c, d]) if (fold(x)) bad.add("side by side, and a table folded: " + x.querySelector("h3").textContent); }));
  return { bad: [...bad], ...seen };
}, [host, HOUSE]);
const resize = async (page, width, height) => { await page.setViewportSize({ width, height }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))))); };
const WIDTHS = [360, 390, 430, 720, 721, 768, 1024, 1099, 1100, 1280, 1399, 1400, 1699, 1700, 1850];
const list = (a, n = 5) => a.slice(0, n).join(" | ") + (a.length > n ? " +" + (a.length - n) : "");

// What was changed on purpose since that page (25 Dec 2026, slice 6.7), text by text: a long dash between two sentences is a comma,
// and in the clients by value one who is not to be contacted is marked. The figures stay the evidence's own.
const SINCE = [["47 dates on file — 23 of them", "47 dates on file, 23 of them"], ["47 дат в базе — из них 23", "47 дат в базе, из них 23"], ["купили один раз — это 6,20", "купили один раз, это 6,20"], ["из них в базе — 41.", "из них в базе 41."],
  ...["DLD-0005", "DLD-0007"].flatMap((id) => [["My clients by value", "do not contact"], ["Мои клиенты по ценности", "не беспокоить"]].map(([card, mark]) => [id + ":", id + " · " + mark + ":", card]))];
const since = (card, x) => SINCE.reduce((s, [was, now, only]) => (only && only !== card ? s : s.replace(was, now)), x);

module.exports = async (run, browser) => {
  // ---------------------------------------------------------------- 1. the figures
  await run("views 1: every figure as it was", async () => {
    const now = {};
    for (const [view, opts] of VIEWS) {
      const { ctx, page } = await full(browser, { width: 1280, height: 900 }, { ...opts, view });
      now[view] = {};
      for (const lang of ["en", "ru"]) { await speak(page, view, lang); now[view][lang] = await texts(page, HOST[view]); }
      await ctx.close();
    }
    if (process.env.WRITE_FIGURES) return fs.writeFileSync(process.env.WRITE_FIGURES, JSON.stringify(now, null, 0).replace(/("[^"]*":\[)|(",)(?=")/g, "$1$2\n") + "\n");
    const was = JSON.parse(fs.readFileSync(FIGURES, "utf8"));
    for (const [view] of VIEWS) for (const lang of ["en", "ru"]) {
      const a = was[view][lang], b = now[view][lang], gone = [];
      for (const [card, list] of Object.entries(a)) { const left = [...(b[card] || [])]; for (const x of list.map((t) => since(card, t))) { const i = left.indexOf(x); if (i < 0) gone.push(card + " › " + x); else left.splice(i, 1); } }
      const n = Object.values(a).flat().length;
      check(`${view}, ${lang}: every figure reads as before, in its own card, row and column (${n} texts)`, n > 100 && !gone.length, gone.length + " gone: " + gone.slice(0, 4).join(" || "));
    }
  });
  // ---------------------------------------------------------------- 2. the look
  for (const [view, opts] of VIEWS) await run("views 2: the look of " + view + " at every width", async () => {
    const { ctx, page, errors } = await full(browser, { width: 1280, height: 900 }, { ...opts, view, touch: true });
    const size = (sel) => page.$eval(sel, (h) => { const c = getComputedStyle(h); return [h.tagName, c.fontSize, c.fontFamily, c.fontWeight, c.color].join(" "); });
    const title = await size(HOST[view] + " h1");
    check(view + ": what a chart or a table holds is closed until asked for", await page.$$eval(HOST[view] + " details", (d) => d.every((x) => !x.open)) && (await page.$$(HOST[view] + " details.numbers")).length === (view === "insights" ? 10 : 0));
    if (view === "insights") {   // one cell more, so that all four shades of the matrix are on the screen
      await page.evaluate(() => { const top = Math.max(...S.ins.grid.map((g) => g.spend)); S.ins.grid.find((g) => g.abc === "B" && g.lifecycle === "Active").spend = top * .4; renderInsights(); });
      const shades = await page.$$eval(".heat", (h) => [...new Set(h.map((x) => getComputedStyle(x).backgroundColor))].length);
      check("insights: the matrix has four shades", shades === 4, shades);
    }
    for (const lang of ["en", "ru"]) {
      await speak(page, view, lang);
      const found = {}, sum = { text: 0, cells: 0, presses: 0, tables: 0, folded: 0, pairs: 0 };
      for (const open of [false, true]) for (const w of WIDTHS) {
        await resize(page, w, 900);
        await page.$$eval(HOST[view] + " details", (d, o) => d.forEach((x) => { x.open = o; }), open);
        const { bad, ...seen } = await faults(page, HOST[view]);
        for (const k of Object.keys(sum)) sum[k] += seen[k];
        if (w >= 1280 && seen.folded) bad.push(seen.folded + " tables folded on a wide screen");
        for (const b of bad) (found[b] ??= new Set()).add(w);
      }
      const all = Object.entries(found).map(([b, w]) => [...w].join(",") + " px: " + b);
      check(`${view}, ${lang}: house colours only, 4.5:1, presses of 44 px, whole words, frames, tables that fold (${sum.text} texts, ${sum.presses} presses, ${sum.tables} tables, ${sum.folded} folded, ${sum.pairs} pairs)`,
        !all.length && sum.text > 1000 && sum.presses > 300 && sum.folded > 20 && sum.tables > sum.folded && sum.pairs > 4 && (view !== "insights" || sum.cells > 400), list(all));
    }
    await speak(page, view, "en");
    await page.evaluate(() => { S.view = "clients"; renderAll(); });
    const other = await size("main h1, #list-host h1, h1");
    check(view + ": the title is the title of All clients", title === other, title + " / " + other);
    check(view + ": no error", !errors.length, errors.join(" | "));
    await ctx.close();
  });
  // ---------------------------------------------------------------- 3. told without colour
  await run("views 3: near dates, charts told without colour", async () => {
    for (const [view, opts] of VIEWS) {
      const { ctx, page } = await full(browser, { width: 390, height: 844 }, { ...opts, view, touch: true });
      const near = await page.evaluate((v) => {
        if (v === "insights") { S.ins.birthdays.upcoming.at(-1).days = 8; S.ins.birthdays.upcoming.at(-2).days = 7; renderInsights(); }
        const days = v === "cockpit" ? S.ck.doc.dates.map((r) => r.in_days) : S.ins.birthdays.upcoming.map((r) => r.days);
        const drawn = [...document.querySelectorAll(v === "cockpit" ? "#ck-dates .bd" : ".bdays .bd")].map((b) => Number(getComputedStyle(b).fontWeight));
        return { days, wrong: days.filter((d, i) => (d <= 7) !== (drawn[i] >= 600)), same: days.length === drawn.length };
      }, view);
      check(view + ": a date within a week is in bold, and no other", near.same && !near.wrong.length && near.days.some((d) => d <= 7) && near.days.some((d) => d > 7), JSON.stringify(near));
      if (view === "insights") {
        const told = await page.evaluate(() => ({
          columns: [...document.querySelectorAll(".col")].filter((c) => !/\d/.test(c.querySelector(".cap").textContent) || !c.querySelector(".xl").textContent.trim() || !/\d/.test(c.getAttribute("aria-label"))).length,
          bars: [...document.querySelectorAll(".hbar")].filter((c) => !c.querySelector(".hl").textContent.trim() || !/\d/.test(c.querySelector(".hv").textContent) || !/\d/.test(c.getAttribute("aria-label"))).length,
          order: [...document.querySelectorAll(".cols .legend")].map((l) => l.textContent), twice: document.querySelectorAll(".col .part.s2").length,
          under: [...document.querySelectorAll(".col .bar")].filter((b) => b.querySelector(".s1") && b.querySelector(".s2")).every((b) => b.querySelector(".s1").getBoundingClientRect().top >= b.querySelector(".s2").getBoundingClientRect().bottom - 1),
          two: [...document.querySelectorAll(".hbar")].filter((h) => h.querySelectorAll(".track").length === 2).every((h) => /\d+% of clients · \d+% of spend/.test(h.textContent)) }));
        check("insights: every column and bar has its number and its name; two colours are told apart by their place, and the words say so", !told.columns && !told.bars && told.under && told.two && told.twice > 5
          && told.order.length === 2 && told.order.every((t) => /, below.*, on top/.test(t)), JSON.stringify(told));
        await page.$eval(".col", (c) => c.scrollIntoView({ block: "center" })); await page.waitForTimeout(150);   // a scroll puts the words away
        await page.focus(".col >> nth=0");
        const tip = await page.$eval("#viztip", (t) => [t.classList.contains("show"), t.textContent, getComputedStyle(t).backgroundColor]);
        check("insights: a mark in focus says what it holds", tip[0] && /new clients/.test(tip[1]) && tip[2] === "rgb(0, 26, 74)", tip);
      }
      await page.evaluate(() => { S.discreet = true; renderAll(); });
      const sums = await page.evaluate((h) => document.querySelector(h).innerText.match(/\d[\d.,]*\s?(bn|m)\b/g), HOST[view]);
      check(view + ": with the amounts hidden no sum is left on the screen", !sums && (await page.$eval(HOST[view], (h) => h.innerText)).includes("•••"), sums);
      await ctx.close();
    }
  });
  // ---------------------------------------------------------------- 4. the presses
  await run("views 4: every press opens what it opened before", async () => {
    const { ctx, page, calls, errors } = await full(browser, { width: 1280, height: 900 }, { view: "insights" });
    const now = await presses(page);
    if (process.env.WRITE_PRESSES) fs.writeFileSync(process.env.WRITE_PRESSES, JSON.stringify(now, null, 1) + "\n");
    else {
      const was = JSON.parse(fs.readFileSync(PRESSES, "utf8")), n = Object.values(was).flat().length, lost = [], more = [];
      for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) { const a = was[k] || [], b = now[k] || []; lost.push(...a.filter((x) => !b.includes(x)).map((x) => k + ": " + x)); more.push(...b.filter((x) => !a.includes(x)).map((x) => k + ": " + x)); }
      check(`insights: all ${n} lists still open, with the same filters and chip, and no other`, n > 90 && !lost.length && !more.length, "lost " + list(lost, 3) + " / new " + list(more, 3));
    }
    // by the hand, through the page: a mark, a row by the keyboard, a figure
    for (const [what, act, want] of [
      ["a cell of the matrix", () => page.click(".heat >> nth=0"), { abc_class: "A", lifecycle_status: "Active" }],
      ["a priority row by Enter", async () => { await page.focus(".plays tbody tr"); await page.keyboard.press("Enter"); }, { rfm_segment: "Cannot lose" }],
      ["a month", () => page.click(".cols.many .col >> nth=2"), { birth_month: 3, do_not_contact: "exclude" }]]) {
      const from = calls.length;
      await act(); await page.waitForSelector("table.clients");
      const c = calls.slice(from).find((x) => x.action === "clients");
      check("insights: " + what + " opens the list asked for that", c && Object.entries(want).every(([k, v]) => c[k] === v), JSON.stringify(c));
      await page.click('.kit-tab[data-view="insights"]'); await page.waitForSelector("#ins-host[aria-busy=false] .icard");
    }
    const from = calls.length, all = "#ins-host .seg-ctl button >> nth=1";
    await page.click(all); await page.waitForSelector("#ins-host[aria-busy=false] .icard");
    check("insights: the other basis asks with related parties, is marked and keeps the focus", calls.slice(from).some((c) => c.action === "insights" && c.include_related === true)
      && await page.$eval(all, (b) => b.getAttribute("aria-pressed") === "true" && b === document.activeElement));
    check("insights: no error", !errors.length, errors.join(" | "));
    await ctx.close();
  });
  await run("views 5: the Cockpit of a manager: the choice of seller, the figures, Open all", async () => {
    const { ctx, page, calls, errors } = await full(browser, { width: 1850, height: 900 }, { view: "cockpit", pass: "manager" });
    const sel = "#cockpit-host .ck-pick select", other = await page.$eval(sel, (s) => [...s.options].map((o) => o.value).find((v) => v && v !== s.value));
    const label = await page.$eval(sel, (s) => { const l = s.labels[0]; return !!l && l.getClientRects().length > 0 && l.textContent; });
    let from = calls.length;
    await page.selectOption(sel, other); await page.waitForFunction((o) => S.ck && !S.ck.loading && S.ck.rep === o, other);
    check("cockpit: the choice of seller has its word and asks for that seller", label && calls.slice(from).some((c) => c.action === "cockpit" && c.rep === other), label);
    await page.click("#ck-kpi-contact button, button#ck-kpi-contact");
    check("cockpit: a figure leads to its card", await page.evaluate(() => { const c = document.querySelector("#ck-contact").closest(".icard"), r = c.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }));
    const id = await page.$eval("#ck-contact tbody tr", (r) => r.dataset.id);
    from = calls.length;
    await page.click("#ck-contact tbody tr"); await page.waitForFunction((i) => S.cardId === i, id);
    check("cockpit: a row opens its client", calls.slice(from).some((c) => c.action === "client" && c.id === id), id);
    await page.evaluate(() => closeCard(true)); await page.waitForSelector("#ck-clients-all");
    from = calls.length;
    await page.click("#ck-clients-all"); await page.waitForSelector("table.clients");
    check("cockpit: Open all opens the seller's list", calls.slice(from).some((c) => c.action === "clients" && c.client_owner === other), JSON.stringify(calls.slice(from).map((c) => [c.action, c.client_owner])));
    check("cockpit: no error", !errors.length, errors.join(" | "));
    await ctx.close();
  });
};
