// The kit's confirm (ui/confirm.js, over ui/dialog.js) on the examples page (ui/examples/actions.html).
// The page is rebuilt first (python3 ui/build_examples.py) and served from the repository under a made-up address.
// Run from anywhere:  node qa/actions.cjs   (ONLY="text" runs the groups whose name contains it)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.join(__dirname, "..");
const BASE = "https://tools.test/delardi-board/";
const PAGE = BASE + "ui/examples/actions.html";
const ONLY = process.env.ONLY || "";
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const TYPES = { ".html": "text/html", ".webp": "image/webp", ".svg": "image/svg+xml", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
const SIZES = { 360: 740, 390: 844, 768: 1024, 1024: 768, 1280: 800 };
const RED = "rgb(140, 47, 47)";
const VERB40 = "Перепроверитьпереподтвердитьвсеизменения";
const GUARD = 350; // just past the confirming button's 300 ms

async function open(browser, query, opts = {}) {
  const width = opts.width || 1280;
  const ctx = await browser.newContext({ viewport: { width, height: opts.height || SIZES[width] || 800 }, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "Asia/Tashkent", locale: "en-GB" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ctx.route("**/*", async (r) => {
    const u = r.request().url();
    if (u.startsWith("data:")) return r.continue();
    if (!u.startsWith(BASE)) return r.abort();
    let rel = decodeURIComponent(new URL(u).pathname.slice("/delardi-board/".length));
    if (rel === "" || rel.endsWith("/")) rel += "index.html";
    const f = path.join(ROOT, rel);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f) });
    return r.fulfill({ status: 404, contentType: "text/html", body: "<!DOCTYPE html><title>gone</title><p>not here</p>" });
  });
  await page.goto(PAGE + (query ? "?" + query : ""));
  await page.waitForSelector("#open-plain");
  return { ctx, page, errors };
}

// Every visible control under root is at least 44 × 44; no visible text under 11 px. → list of problems
const sizes = (page, sel) => page.evaluate((sel) => {
  const out = [];
  for (const root of document.querySelectorAll(sel)) {
    for (const n of root.querySelectorAll("a[href], button, [role=button], input, select")) {
      const r = n.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (r.width < 43.5 || r.height < 43.5) out.push("small control " + (n.textContent || n.getAttribute("aria-label") || n.tagName).trim().slice(0, 30) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode, el = t.parentElement;
      if (!t.textContent.trim() || !el.getClientRects().length) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11) out.push("small text " + t.textContent.trim().slice(0, 20) + " " + fs);
    }
  }
  return out;
}, sel);
const active = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a ? { id: a.id, text: (a.textContent || "").trim().slice(0, 60), inDialog: !!a.closest(".kit-dlg"), cancel: a.hasAttribute("data-kit-cancel"), ok: a.hasAttribute("data-kit-ok"), tag: a.tagName } : null;
});
const answers = (page) => page.evaluate(() => window.demo.results.map((r) => r.name + ":" + r.v));
const dialogs = (page) => page.evaluate(() => document.querySelectorAll(".kit-dlg-wrap").length);
// Every element that draws the muted red (text, background, border, outline) → short descriptions
const reds = (page) => page.evaluate((RED) => {
  const out = [];
  for (const n of document.querySelectorAll("*")) {
    if (!n.getClientRects().length) continue;
    const s = getComputedStyle(n);
    const hit = [s.color, s.backgroundColor, s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor, s.outlineStyle !== "none" ? s.outlineColor : ""].some((c) => c === RED);
    if (hit) out.push({ tag: n.tagName, cls: n.className, ok: n.hasAttribute("data-kit-ok"), text: (n.textContent || "").trim().slice(0, 30) });
  }
  return out;
}, RED);
const geometry = (page) => page.evaluate(() => {
  const box = document.querySelector(".kit-dlg"), r = box.getBoundingClientRect();
  const c = box.querySelector("[data-kit-cancel]").getBoundingClientRect(), o = box.querySelector("[data-kit-ok]").getBoundingClientRect();
  const row = box.querySelector(".kit-dlg-actions"), rs = getComputedStyle(row), rr = row.getBoundingClientRect();
  const inner = rr.width - parseFloat(rs.paddingLeft) - parseFloat(rs.paddingRight);
  return { box: { l: r.left, r: r.right, b: r.bottom, w: r.width }, vw: innerWidth, vh: innerHeight, cancel: { l: c.left, t: c.top, w: c.width }, ok: { l: o.left, t: o.top, w: o.width }, inner,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
});

async function main() {
  // ---- the page is built from the kit, and the committed copy is the built one
  const built = path.join(ROOT, "ui/examples/actions.html");
  const before = fs.existsSync(built) ? fs.readFileSync(built) : null;
  const r = cp.spawnSync("python3", [path.join(ROOT, "ui/build_examples.py")], { encoding: "utf8" });
  check("ui/build_examples.py builds the actions page", r.status === 0 && fs.existsSync(built), (r.stderr || r.stdout || "").slice(-300));
  if (r.status !== 0 || !fs.existsSync(built)) { console.log(pass + " passed, " + fail + " failed"); process.exit(1); }
  const after = fs.readFileSync(built);
  check("the committed actions page is the built one", before !== null && before.equals(after), "rebuild and commit ui/examples/actions.html");
  const html = after.toString("utf8");
  check("the actions page carries no comments", !/<!--/.test(html) && !/^\s*\/\/ /m.test(html) && !/\/\*(?!!)[\s\S]*?\*\//.test(html.replace(/url\([^)]*\)/g, "")));
  check("the actions page reaches no other site", !/https?:\/\/(?!www\.w3\.org)[a-z]/i.test(html.replace(/https:\/\/hugduzqwyqwryicfzipu\.supabase\.co\/functions\/v1\/hub-api/g, "")));

  const browser = await chromium.launch();
  const group = async (name, fn) => {
    if (ONLY && !name.includes(ONLY)) return;
    try { await fn(); } catch (e) { check(name + ": ran to the end", false, e.message.split("\n")[0]); }
  };

  // ---- the confirm at every width, in both languages
  await group("confirm", async () => {
    for (const width of [360, 390, 768, 1024, 1280]) for (const lang of ["en", "ru"]) {
      const tag = "confirm " + width + " " + lang;
      const ru = lang === "ru";
      const { ctx, page, errors } = await open(browser, "lang=" + lang, { width });
      const CANCEL = ru ? "Отмена" : "Cancel";

      // the plain one: role, title, focus, Enter cancels
      await page.click("#open-plain");
      let d = await page.evaluate(() => {
        const b = document.querySelector(".kit-dlg");
        const t = document.getElementById(b.getAttribute("aria-labelledby"));
        const btns = Array.from(b.querySelectorAll(".kit-dlg-actions button")).map((n) => ({ text: n.textContent, cls: n.className }));
        return { role: b.getAttribute("role"), modal: b.getAttribute("aria-modal"), title: t && t.textContent, btns, app: document.getElementById("app").inert };
      });
      const PT = ru ? "Отправить бриф в архив?" : "Archive the brief?";
      check(tag + ": role dialog, aria-modal, labelled by its title", d.role === "dialog" && d.modal === "true" && d.title === PT, d);
      check(tag + ": Cancel (btn) then the verb (btn primary)", d.btns.length === 2 && d.btns[0].text === CANCEL && d.btns[0].cls === "btn" && d.btns[1].text === (ru ? "В архив" : "Archive") && d.btns[1].cls === "btn primary", d.btns);
      let a = await active(page);
      check(tag + ": focus is on Cancel", a && a.cancel && a.text === CANCEL, a);
      let g = await geometry(page);
      if (width <= 720) {
        check(tag + ": a bottom sheet, the confirming button on top, full width, Cancel under it",
          Math.abs(g.box.l) < 1 && Math.abs(g.box.w - g.vw) < 1 && Math.abs(g.box.b - g.vh) < 1 && g.ok.t < g.cancel.t && Math.abs(g.ok.w - g.inner) < 1 && Math.abs(g.cancel.w - g.inner) < 1, g);
      } else {
        check(tag + ": centred, Cancel left and the confirming button right on one row", Math.abs(g.box.w - 480) < 1 && Math.abs(g.box.l + g.box.w / 2 - g.vw / 2) < 1 && g.cancel.l < g.ok.l && Math.abs(g.cancel.t - g.ok.t) < 1, g);
      }
      const small = await sizes(page, ".kit-dlg");
      check(tag + ": controls at least 44 × 44, no text under 11 px", small.length === 0, small);
      check(tag + ": no sideways scroll", g.sw <= g.cw && g.box.r <= g.vw + 0.5, g);
      check(tag + ": no muted red in a plain confirm", (await reds(page)).length === 0, await reds(page));
      // Tab reaches the confirming button and stays inside
      let out = 0, reached = false;
      for (let i = 0; i < 6; i++) { await page.keyboard.press("Tab"); const x = await active(page); if (!x.inDialog) out++; if (x.ok) reached = true; }
      for (let i = 0; i < 6; i++) { await page.keyboard.press("Shift+Tab"); if (!(await active(page)).inDialog) out++; }
      check(tag + ": Tab reaches the confirming button and stays inside", reached && out === 0, { reached, out });
      await page.focus(".kit-dlg [data-kit-cancel]");
      await page.keyboard.press("Enter");
      a = await active(page);
      check(tag + ": Enter on Cancel cancels; focus back on the opener", (await dialogs(page)) === 0 && (await answers(page)).join() === "plain:false" && a.id === "open-plain", { a, ans: await answers(page) });

      // Escape, the scrim, a second kitConfirm
      await page.click("#open-plain");
      await page.keyboard.press("Escape");
      check(tag + ": Escape resolves false", (await dialogs(page)) === 0 && (await answers(page)).slice(-1)[0] === "plain:false", await answers(page));
      await page.click("#open-plain");
      await page.waitForTimeout(GUARD);
      await page.mouse.click(5, 5);
      check(tag + ": the scrim resolves false", (await dialogs(page)) === 0 && (await answers(page)).slice(-1)[0] === "plain:false", await answers(page));
      await page.click("#open-plain");
      await page.evaluate(() => { window.__second = kitConfirm({ title: "Second", ok: "Go on", lang: "en" }); window.__second.then((v) => { window.__secondV = v; }); });
      d = await page.evaluate(() => ({ n: document.querySelectorAll(".kit-dlg").length, title: document.querySelector(".kit-dlg-title").textContent }));
      check(tag + ": a second kitConfirm replaces the first, which resolves false", d.n === 1 && d.title === "Second" && (await answers(page)).slice(-1)[0] === "plain:false" && (await answers(page)).length === 4, { d, ans: await answers(page) });
      await page.keyboard.press("Escape");
      check(tag + ": ... and the second resolves false on Escape", (await page.evaluate(() => window.__secondV)) === false && (await dialogs(page)) === 0);

      // the confirming button: ignored for 300 ms, then true exactly once
      const early = await page.evaluate(() => { document.getElementById("open-plain").click(); const b = document.querySelector(".kit-dlg [data-kit-ok]"); window.__ok = b; b.click(); return document.querySelectorAll(".kit-dlg-wrap").length; });
      check(tag + ": the confirming button ignores activation for the first 300 ms", early === 1 && (await answers(page)).length === 4, await answers(page));
      await page.waitForTimeout(GUARD);
      await page.click(".kit-dlg [data-kit-ok]");
      await page.evaluate(() => { window.__ok.click(); window.__ok.click(); });
      await page.waitForTimeout(20);
      const okAns = (await answers(page)).slice(4);
      check(tag + ": the confirming button resolves true, exactly once", okAns.join() === "plain:true" && (await dialogs(page)) === 0, okAns);

      // a double click on the opener does not confirm
      await page.dblclick("#open-double");
      await page.waitForTimeout(GUARD + 100);
      check(tag + ": a double click on the opener does not confirm", (await dialogs(page)) === 1 && !(await answers(page)).some((x) => x.startsWith("double")), await answers(page));
      await page.keyboard.press("Escape");

      // kitMenuClose (lock) cancels it
      await page.click("#open-plain");
      await page.evaluate(() => kitMenuClose());
      await page.waitForTimeout(20);
      d = await page.evaluate(() => ({ n: document.querySelectorAll(".kit-dlg-wrap").length, inert: document.getElementById("app").inert }));
      check(tag + ": kitMenuClose() resolves false and removes it", d.n === 0 && !d.inert && (await answers(page)).slice(-1)[0] === "plain:false", { d, ans: await answers(page) });

      // a redraw behind leaves the dialog and its focus
      await page.click("#open-plain");
      await page.keyboard.press("Tab");
      const renders = await page.evaluate(() => window.demo.renders);
      await page.evaluate(() => window.demo.render());
      a = await active(page);
      d = await page.evaluate(() => ({ n: document.querySelectorAll(".kit-dlg-wrap").length, inert: document.getElementById("app").inert, hidden: document.getElementById("app").getAttribute("aria-hidden"), renders: window.demo.renders }));
      check(tag + ": a redraw behind leaves the dialog and its focus", d.renders === renders + 1 && d.n === 1 && d.inert && d.hidden === "true" && a.ok, { d, a });
      await page.keyboard.press("Escape");

      // the destructive one, with its changes
      await page.click("#open-danger");
      d = await page.evaluate(() => {
        const b = document.querySelector(".kit-dlg");
        const rows = Array.from(b.querySelectorAll(".kit-change")).map((r) => {
          const l = r.querySelector(".kit-change-lbl"), was = r.querySelector(".kit-change-was"), arr = r.querySelector(".kit-change-arrow"), nw = r.querySelector(".kit-change-new");
          const ls = getComputedStyle(l);
          return { label: l.textContent, tt: ls.textTransform, lfs: ls.fontSize, ls: ls.letterSpacing, lc: ls.color, was: was && was.textContent, wasC: was && getComputedStyle(was).color, arrow: !!arr, arrC: arr && getComputedStyle(arr).color,
            nw: nw.textContent, nwC: getComputedStyle(nw).color, nwF: getComputedStyle(nw).fontFamily };
        });
        const ok = b.querySelector("[data-kit-ok]");
        return { rows, ok: { cls: ok.className, text: ok.textContent, color: getComputedStyle(ok).color, border: getComputedStyle(ok).borderTopColor } };
      });
      check(tag + ": three change rows, the third without a 'was'", d.rows.length === 3 && d.rows[0].was && d.rows[1].was && d.rows[2].was === null && !d.rows[2].arrow && d.rows[0].arrow, d.rows);
      check(tag + ": label in small capitals; was in slate; arrow and new value in navy, Palatino",
        d.rows.every((x) => x.tt === "uppercase" && x.lfs === "12px" && x.lc === "rgb(91, 100, 120)" && x.nwC === "rgb(0, 26, 74)" && /Palatino/.test(x.nwF)) && d.rows[0].wasC === "rgb(91, 100, 120)" && d.rows[0].arrC === "rgb(0, 26, 74)", d.rows);
      check(tag + ": the confirming button is btn danger, in the muted red", d.ok.cls === "btn danger" && d.ok.color === RED && d.ok.border === RED && d.ok.text === (ru ? "Удалить чек" : "Delete receipt"), d.ok);
      const rd = await reds(page);
      check(tag + ": the muted red is only on the confirming button", rd.length === 1 && rd[0].ok, rd);
      a = await active(page);
      check(tag + ": focus is on Cancel in the destructive one too", a && a.cancel, a);
      g = await geometry(page);
      check(tag + ": no sideways scroll with the changes", g.sw <= g.cw && g.box.r <= g.vw + 0.5, g);
      const small2 = await sizes(page, ".kit-dlg");
      check(tag + ": the destructive one: controls at least 44 × 44, no text under 11 px", small2.length === 0, small2);
      await page.keyboard.press("Escape");
      check(tag + ": Escape on the destructive one resolves false", (await answers(page)).slice(-1)[0] === "danger:false");

      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // ---- text only, ok required, long verbs, the timed redraw
  await group("details", async () => {
    const { ctx, page, errors } = await open(browser, "lang=en", { width: 1280 });
    const m = await page.evaluate(() => {
      kitConfirm({ title: "Markup <i>t</i>", body: "Body <b>y</b>", changes: [{ label: "<b>x</b>", was: "<i>a</i>", becomes: "<b>x</b>" }], ok: "Save", lang: "en" });
      const b = document.querySelector(".kit-dlg");
      return { tags: b.querySelectorAll(".kit-dlg-title *, .kit-dlg-body b, .kit-dlg-body i").length, label: b.querySelector(".kit-change-lbl").textContent, was: b.querySelector(".kit-change-was").textContent, nw: b.querySelector(".kit-change-new").textContent, body: b.querySelector(".kit-dlg-body").textContent };
    });
    check("details: <b>x</b> in a change row is shown literally", m.tags === 0 && m.label === "<b>x</b>" && m.was === "<i>a</i>" && m.nw === "<b>x</b>" && m.body.includes("Body <b>y</b>"), m);
    await page.keyboard.press("Escape");
    const k = await page.evaluate(() => { const n = kitChanges([{ label: "Total", was: "10", becomes: "12" }, { label: "New", becomes: "3" }]); return { tag: n.nodeType, rows: n.querySelectorAll(".kit-change").length, text: n.textContent }; });
    check("details: kitChanges(rows) returns a node with one row per change", k.tag === 1 && k.rows === 2 && /10.*→.*12/.test(k.text) && !/→\s*3|3\s*→/.test(k.text.replace(/10.*12/, "")), k);
    const body = await page.evaluate(() => {
      const n = document.createElement("strong"); n.id = "a-node"; n.textContent = "a node";
      kitConfirm({ title: "Mixed", body: ["first line", n, "third line"], ok: "Save", lang: "en" });
      return Array.from(document.querySelector(".kit-dlg-body").children).map((c) => c.tagName + ":" + c.textContent);
    });
    check("details: body may be a string, a node or a list of both", JSON.stringify(body) === JSON.stringify(["P:first line", "STRONG:a node", "P:third line"]), body);
    await page.keyboard.press("Escape");
    const no = await page.evaluate(async () => {
      let r;
      try { await kitConfirm({ title: "No verb", lang: "en" }); r = "resolved"; } catch (e) { r = "rejected"; }
      return { r, n: document.querySelectorAll(".kit-dlg-wrap").length };
    });
    check("details: a call without ok rejects and opens nothing", no.r === "rejected" && no.n === 0, no);
    const lbl = await page.evaluate(() => { kitConfirm({ title: "Own cancel", ok: "Send", cancel: "Not now", lang: "en" }); return document.querySelector(".kit-dlg [data-kit-cancel]").textContent; });
    check("details: a given cancel label is used", lbl === "Not now", lbl);
    await page.keyboard.press("Escape");
    // the timed redraw from the page's own button
    await page.click("#refresh");
    await page.click("#open-plain");
    const r0 = await page.evaluate(() => window.demo.renders);
    await page.waitForTimeout(1300);
    const t = await page.evaluate(() => ({ renders: window.demo.renders, n: document.querySelectorAll(".kit-dlg-wrap").length, focus: !!document.activeElement.closest(".kit-dlg") && document.activeElement.hasAttribute("data-kit-cancel") }));
    check("details: the page's timed redraw leaves the dialog and its focus", t.renders === r0 + 1 && t.n === 1 && t.focus, t);
    await page.keyboard.press("Escape");
    check("details: no page errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ---- Russian at 360 px: a 40-letter verb
  await group("long verb", async () => {
    check("long verb: the word has 40 letters", VERB40.length === 40, VERB40.length);
    for (const danger of [false, true]) {
      const { ctx, page } = await open(browser, "lang=ru", { width: 360 });
      const g = await page.evaluate(({ verb, danger }) => {
        kitConfirm({ title: "Подтвердить все изменения на складе?", changes: [{ label: "Позиции", was: "1 250 000 UZS", becomes: "0 UZS" }], ok: verb, danger, lang: "ru" });
        const b = document.querySelector(".kit-dlg"), ok = b.querySelector("[data-kit-ok]"), r = b.getBoundingClientRect(), o = ok.getBoundingClientRect(), s = getComputedStyle(ok);
        const cut = s.overflow === "hidden" && s.textOverflow === "ellipsis";
        return { fits: ok.scrollWidth <= ok.clientWidth + 1 || cut, inBox: o.left >= r.left - 0.5 && o.right <= r.right + 0.5, box: r.right <= innerWidth + 0.5 && r.left >= -0.5, bw: b.scrollWidth <= b.clientWidth + 1,
          sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h: o.height };
      }, { verb: VERB40, danger });
      check("long verb 360 ru" + (danger ? " danger" : "") + ": cut or wrapped inside the button, the dialog does not overflow", g.fits && g.inBox && g.box && g.bw && g.sw <= g.cw && g.h >= 43.5, g);
      await ctx.close();
    }
  });

  await browser.close();
  console.log(pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.log("FAIL crashed: " + e.message); console.log(pass + " passed, " + (fail + 1) + " failed"); process.exit(1); });
