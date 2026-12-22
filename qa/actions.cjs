// The kit's confirm (ui/confirm.js, over ui/dialog.js), undo bar (ui/undo.js) and "unsaved typing asks" (ui/unsaved.js,
// with the ways out of ui/shell.js) on the examples page (ui/examples/actions.html).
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

// The undo bar as the page shows it → null when there is none. The bar's text follows the bar by a moment (the kit puts
// the empty live region in first, so that a screen reader announces it): the text is waited for.
const undoText = (page) => page.waitForFunction(() => { const t = document.querySelector(".kit-undo .kit-undo-text"); return !t || t.textContent !== ""; }, null, { timeout: 1000 }).catch(() => {});
const undoBar = async (page) => { await undoText(page); return undoBarNow(page); };
const undoBarNow = (page) => page.evaluate(() => {
  const all = document.querySelectorAll(".kit-undo");
  const b = all[0];
  if (!b) return null;
  const r = b.getBoundingClientRect(), s = getComputedStyle(b), btn = b.querySelector("button");
  const br = btn && btn.getBoundingClientRect(), secs = b.querySelector(".kit-undo-secs"), bottom = document.getElementById("demo-bottom").getBoundingClientRect();
  return { n: all.length, role: b.getAttribute("role"), live: b.getAttribute("aria-live"), text: (b.querySelector(".kit-undo-text") || b).textContent,
    secs: secs ? secs.textContent : null, btn: btn ? { text: btn.textContent, w: br.width, h: br.height, disabled: btn.disabled, tag: btn.tagName, type: btn.type } : null,
    box: { l: r.left, r: r.right, t: r.top, b: r.bottom }, bottomTop: bottom.top, vw: innerWidth, vh: innerHeight,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    bg: s.backgroundColor, color: s.color, shadow: s.boxShadow, radius: s.borderTopLeftRadius, inBody: b.parentNode === document.body };
});
const NAVY = ["rgb(0, 26, 74)", "rgb(8, 41, 102)"];
const rowsNow = (page) => page.evaluate(() => window.demo.rows.slice());
// Counts the dialogs the page opens from now on (window.__asked)
const countAsks = (page) => page.evaluate(() => {
  window.__asked = 0;
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains("kit-dlg-wrap")) window.__asked++; }).observe(document.body, { childList: true });
});
const asked = (page) => page.evaluate(() => window.__asked);
const question = (page) => page.evaluate(() => {
  const b = document.querySelector(".kit-dlg");
  if (!b) return null;
  const btns = Array.from(b.querySelectorAll(".kit-dlg-actions button")).map((n) => ({ text: n.textContent, cls: n.className, cancel: n.hasAttribute("data-kit-cancel"), ok: n.hasAttribute("data-kit-ok") }));
  return { title: b.querySelector(".kit-dlg-title").textContent, body: b.querySelector(".kit-dlg-body").textContent, btns, focus: document.activeElement && document.activeElement.textContent };
});
// waits on the page's own reaction (each falls through after 3 s, so the check that follows decides): a question open,
// no question open, the Back guard step in place
const asking = (page) => page.waitForFunction(() => document.querySelectorAll(".kit-dlg-wrap").length > 0, null, { timeout: 3000 }).catch(() => {});
const answered = (page) => page.waitForFunction(() => !document.querySelector(".kit-dlg-wrap"), null, { timeout: 3000 }).catch(() => {});
const armed = (page) => page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard), null, { timeout: 3000 }).catch(() => {});
const unloadPrevented = (page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
const noteState = (page) => page.evaluate(() => { const n = document.getElementById("note"); return { value: n.value, caret: n.selectionStart, end: n.selectionEnd, focus: document.activeElement === n }; });
// type into the note and put the caret after the third character
async function typeNote(page, text) {
  await page.click("#note");
  await page.keyboard.type(text);
  await page.evaluate(() => document.getElementById("note").setSelectionRange(3, 3));
}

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
    try { await fn(); } catch (e) { check(name + ": ran to the end", false, e.message.split("\n").slice(0, process.env.DEBUG ? 12 : 1).join(" | ")); }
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
      // Enter at once, with the focus where the dialog put it (nothing has moved it)
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => !document.querySelector(".kit-dlg-wrap"));
      a = await active(page);
      check(tag + ": Enter on the default focus (Cancel) cancels; focus back on the opener", (await dialogs(page)) === 0 && (await answers(page)).join() === "plain:false" && a.id === "open-plain", { a, ans: await answers(page) });

      // the layout, sizes and Tab, on the dialog opened again; Escape closes it
      await page.click("#open-plain");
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
      // Escape, the scrim, a second kitConfirm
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

  // ---- the confirm with a pick list (choice): required, the confirming button waits, the value comes back
  await group("choice", async () => {
    for (const width of [390, 1280]) for (const lang of ["en", "ru"]) {
      const tag = "choice " + width + " " + lang;
      const ru = lang === "ru";
      const { ctx, page, errors } = await open(browser, "lang=" + lang, { width });
      const last = () => page.evaluate(() => { const r = window.demo.results[window.demo.results.length - 1]; return r ? r.name + ":" + JSON.stringify(r.v) : null; });
      const state = () => page.evaluate(() => {
        const b = document.querySelector(".kit-dlg"), sel = b.querySelector("select.kit-choice-sel"), ok = b.querySelector("[data-kit-ok]"), note = b.querySelector(".kit-confirm-note");
        const lab = sel.closest("label"), r = sel.getBoundingClientRect(), body = b.querySelector(".kit-dlg-body").getBoundingClientRect();
        return { label: lab ? lab.querySelector(".kit-choice-lbl").textContent : null, value: sel.value, opts: Array.from(sel.options).map((o) => o.value + "=" + o.textContent), required: sel.required,
          okDisabled: ok.disabled, focusSel: document.activeElement === sel, h: r.height, w: r.width, bodyW: body.width, fs: parseFloat(getComputedStyle(sel).fontSize), radius: getComputedStyle(sel).borderTopLeftRadius,
          rows: Array.from(b.querySelectorAll(".kit-change")).map((x) => x.querySelector(".kit-change-lbl").textContent + ":" + x.querySelector(".kit-change-val").textContent),
          note: note ? { hidden: note.hidden, text: note.textContent, role: note.getAttribute("role") } : null,
          order: Array.from(b.querySelector(".kit-dlg-body").children).map((c) => c.className) };
      });
      await page.click("#open-choice");
      let d = await state();
      check(tag + ": a labelled native select, nothing chosen, the placeholder first", d.label === (ru ? "Кому передать открытые брифы?" : "Who takes the open briefs?") && d.value === "" && d.required
        && d.opts.length === 4 && d.opts[0] === (ru ? "=Выберите…" : "=Choose…") && d.opts[1] === "anna=Zz Anna" && d.opts[3] === (ru ? "none=Оставить без ответственного" : "none=Leave them with nobody"), d);
      check(tag + ": the confirming button is disabled until a choice is made", d.okDisabled === true, d);
      check(tag + ": focus starts on the pick list", d.focusSel === true, d);
      check(tag + ": the select is at least 44 px high, full width, square", d.h >= 43.5 && d.w <= d.bodyW && d.w >= d.bodyW - 50 && d.radius === "0px" && d.fs >= 15, d);
      check(tag + ": the line, the pick list, the changes, the quiet line, in that order", JSON.stringify(d.order) === JSON.stringify(["kit-calm", "kit-choice", "kit-changes", "kit-calm kit-confirm-note"]), d.order);
      check(tag + ": changes(value) drawn for no choice; the quiet line hidden", d.rows.length === 1 && d.note && d.note.hidden && d.note.role === "status", d);
      const small = await sizes(page, ".kit-dlg");
      check(tag + ": controls at least 44 × 44, no text under 11 px", small.length === 0, small);
      const g = await geometry(page);
      check(tag + ": no sideways scroll", g.sw <= g.cw && g.box.r <= g.vw + 0.5, g);
      // a click on the disabled button does nothing
      await page.waitForTimeout(GUARD);
      await page.evaluate(() => document.querySelector(".kit-dlg [data-kit-ok]").click());
      await page.mouse.click(...(await page.evaluate(() => { const r = document.querySelector(".kit-dlg [data-kit-ok]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
      await page.focus(".kit-choice-sel");
      check(tag + ": the disabled confirming button does nothing", (await dialogs(page)) === 1 && (await last()) === null, await last());
      // Tab: select, Cancel, and round again; the disabled button is skipped
      let seen = [], out = 0;
      for (let i = 0; i < 4; i++) { await page.keyboard.press("Tab"); const x = await active(page); if (!x.inDialog) out++; seen.push(x.ok ? "ok" : x.cancel ? "cancel" : x.tag); }
      check(tag + ": Tab goes between the pick list and Cancel, skipping the disabled button, and stays inside", out === 0 && seen.join() === "cancel,SELECT,cancel,SELECT", seen);
      // a choice: the button wakes, the changes are drawn again, onChange is told
      await page.selectOption(".kit-choice-sel", "anna");
      d = await state();
      check(tag + ": a choice enables the confirming button and redraws the changes", d.okDisabled === false && d.rows.length === 2 && /Zz Carl→Zz Anna$/.test(d.rows[1]) && d.note.hidden, d);
      seen = [];
      for (let i = 0; i < 3; i++) { await page.keyboard.press("Tab"); const x = await active(page); seen.push(x.ok ? "ok" : x.cancel ? "cancel" : x.tag); }
      check(tag + ": Tab now reaches the confirming button", seen.join() === "cancel,ok,SELECT", seen);
      // onChange's promised line is shown; a later choice drops an earlier answer
      await page.selectOption(".kit-choice-sel", "boris");
      d = await state();
      check(tag + ": the confirming button waits while the promised line is on its way", d.okDisabled === true && d.note.hidden, d);
      await page.waitForFunction(() => !document.querySelector(".kit-confirm-note").hidden);
      d = await state();
      check(tag + ": the confirming button is back once the line is shown", d.okDisabled === false, d);
      check(tag + ": the line onChange promised is shown under the changes", d.note.text === (ru ? "Zz Boris на этой неделе отсутствует." : "Zz Boris is away this week.") && /Zz Boris$/.test(d.rows[1]), d);
      await page.selectOption(".kit-choice-sel", "boris");
      await page.selectOption(".kit-choice-sel", "none");
      await page.waitForTimeout(80);
      d = await state();
      check(tag + ": an answer for an earlier choice is dropped", d.note.hidden && d.note.text === "" && d.rows[1].endsWith(ru ? "без ответственного" : "nobody"), d);
      // back to the placeholder: disabled again
      await page.selectOption(".kit-choice-sel", "");
      d = await state();
      check(tag + ": back on the placeholder the button is disabled again", d.okDisabled === true && d.rows.length === 1, d);
      // Escape from the select resolves false; focus back on the opener
      await page.focus(".kit-choice-sel");
      await page.keyboard.press("Escape");
      let a = await active(page);
      check(tag + ": Escape resolves false, focus back on the opener", (await dialogs(page)) === 0 && (await last()) === "choice:false" && a.id === "open-choice", { a, last: await last() });
      // Cancel after a choice: false
      await page.click("#open-choice");
      await page.selectOption(".kit-choice-sel", "anna");
      await page.click(".kit-dlg [data-kit-cancel]");
      check(tag + ": Cancel after a choice resolves false", (await dialogs(page)) === 0 && (await last()) === "choice:false", await last());
      // the confirming button resolves to the chosen value
      await page.click("#open-choice");
      await page.selectOption(".kit-choice-sel", "none");
      await page.waitForTimeout(GUARD);
      await page.click(".kit-dlg [data-kit-ok]");
      check(tag + ": the confirming button resolves to the chosen value", (await dialogs(page)) === 0 && (await last()) === 'choice:"none"', await last());
      check(tag + ": onChange was told every choice", (await page.evaluate(() => window.demo.choices.join())) === "anna,boris,boris,none,,anna,none", await page.evaluate(() => window.demo.choices.join()));
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
    // not required; fixed changes; bad options; a confirm without choice is as before
    const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
    let r = await page.evaluate(() => {
      window.__c = null;
      kitConfirm({ title: "Zz", ok: "Go", lang: "en", changes: [{ label: "A", becomes: "b" }], choice: { label: "Zz pick", placeholder: "Zz any", required: false, options: [{ value: "x", label: "<b>X</b>" }, { value: "" }, null, { value: 7 }] } }).then((v) => { window.__c = v; });
      const b = document.querySelector(".kit-dlg"), sel = b.querySelector("select");
      return { opts: Array.from(sel.options).map((o) => o.value + "=" + o.textContent), ok: b.querySelector("[data-kit-ok]").disabled, req: sel.required, rows: b.querySelectorAll(".kit-change").length, note: !!b.querySelector(".kit-confirm-note"), tags: sel.querySelectorAll("b").length };
    });
    check("choice: required false leaves the button enabled; text only; entries without a value are left out; no onChange, no quiet line",
      JSON.stringify(r.opts) === JSON.stringify(["=Zz any", "x=<b>X</b>", "7=7"]) && r.ok === false && r.req === false && r.rows === 1 && !r.note && r.tags === 0, r);
    await page.waitForTimeout(GUARD);
    await page.click(".kit-dlg [data-kit-ok]");
    check("choice: not required and nothing chosen resolves true, never the empty value (false only means cancel)", (await page.evaluate(() => window.__c)) === true, await page.evaluate(() => window.__c));
    r = await page.evaluate(async () => {
      const p = kitConfirm({ title: "Zz plain", ok: "Go", changes: [{ label: "A", becomes: "b" }], lang: "en" });
      const b = document.querySelector(".kit-dlg");
      const out = { sel: b.querySelectorAll("select, .kit-choice, .kit-confirm-note").length, ok: b.querySelector("[data-kit-ok]").disabled, cancel: document.activeElement.hasAttribute("data-kit-cancel"), kids: Array.from(b.querySelector(".kit-dlg-body").children).map((c) => c.className) };
      kitConfirmCancel();
      out.v = await p;
      return out;
    });
    check("choice: a confirm without it is as before (no select, focus on Cancel, a boolean)", r.sel === 0 && r.ok === false && r.cancel && r.v === false && r.kids.join() === "kit-changes", r);
    await ctx.close();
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

  // ---- the undo bar
  await group("undo", async () => {
    for (const [width, lang] of [[360, "ru"], [390, "en"], [768, "ru"], [1280, "en"]]) {
      const tag = "undo " + width + " " + lang;
      const ru = lang === "ru";
      const { ctx, page, errors } = await open(browser, "lang=" + lang + "&undo=2", { width });
      // the action is done when the bar shows
      await page.click("#undo-archive");
      let rows = await rowsNow(page), u = await undoBar(page);
      check(tag + ": the row is already gone when the bar shows", rows[0] === "Zz brief 2" && u && u.n === 1, { rows: rows.slice(0, 2), u });
      check(tag + ": role=status, aria-live=polite, in the body", u.role === "status" && u.live === "polite" && u.inBody, u);
      check(tag + ": says what was done", u.text.includes("Zz brief 1") && u.text.includes(ru ? "отправлен в архив" : "archived"), u.text);
      check(tag + ": Undo is a real button, at least 44 × 44", u.btn && u.btn.tag === "BUTTON" && u.btn.type === "button" && u.btn.text === (ru ? "Отменить" : "Undo") && u.btn.w >= 43.5 && u.btn.h >= 43.5, u.btn);
      check(tag + ": the seconds show", u.secs === (ru ? "2 с" : "2 s"), u.secs);
      check(tag + ": navy and white, square, no shadow", NAVY.includes(u.bg) && u.color === "rgb(255, 255, 255)" && u.shadow === "none" && u.radius === "0px", u);
      check(tag + ": it does not cover the page's bar at the bottom", u.box.b <= u.bottomTop + 0.5 && u.box.t >= 0, u);
      check(tag + ": inside the window, no sideways scroll", u.box.l >= -0.5 && u.box.r <= u.vw + 0.5 && u.sw <= u.cw, u);
      const small = await sizes(page, ".kit-undo");
      check(tag + ": controls at least 44 × 44, no text under 11 px", small.length === 0, small);
      check(tag + ": no muted red", (await reds(page)).length === 0, await reds(page));
      // Tab from the page's end reaches Undo
      await page.focus("#bottom-btn");
      await page.keyboard.press("Tab");
      const a = await page.evaluate(() => !!document.activeElement.closest(".kit-undo") && document.activeElement.tagName);
      check(tag + ": Tab from the page's end reaches Undo", a === "BUTTON", a);
      // the clock runs down, then the bar goes and a late tap does nothing
      await page.evaluate(() => { window.__late = document.querySelector(".kit-undo button"); });
      await page.waitForTimeout(1150);
      u = await undoBar(page);
      check(tag + ": the seconds count down", u && u.secs === (ru ? "1 с" : "1 s"), u && u.secs);
      await page.waitForTimeout(1100);
      u = await undoBar(page);
      check(tag + ": after the time the bar is gone", u === null, u);
      await page.evaluate(() => window.__late.click());
      await page.waitForTimeout(50);
      check(tag + ": a late tap does nothing", (await page.evaluate(() => window.demo.reverses.length)) === 0 && (await rowsNow(page))[0] === "Zz brief 2", await page.evaluate(() => window.demo.reverses));
      // Undo: the reverse runs once, even on a double click; "Undone."
      await page.click("#undo-archive");
      await page.dblclick(".kit-undo button");
      await page.waitForTimeout(50);
      u = await undoBar(page);
      rows = await rowsNow(page);
      check(tag + ": a double click on Undo calls the reverse once", (await page.evaluate(() => window.demo.reverses.join())) === "2" && rows[0] === "Zz brief 2", { rev: await page.evaluate(() => window.demo.reverses), rows: rows.slice(0, 2) });
      check(tag + ": then says Undone.", u && u.text === (ru ? "Отменено." : "Undone.") && !u.btn, u);
      check(tag + ": still no muted red", (await reds(page)).length === 0, await reds(page));
      // a reverse that fails says its message
      await page.click("#undo-fail");
      await page.click(".kit-undo button");
      await page.waitForTimeout(50);
      u = await undoBar(page);
      check(tag + ": a failing reverse shows its message", u && u.text === (ru ? "Zz сервер отказал." : "Zz server said no."), u);
      check(tag + ": the error is not in the muted red", (await reds(page)).length === 0, await reds(page));
      // a second action replaces the bar; the first stays done
      await page.evaluate(() => { window.demo.reverses.length = 0; });
      await page.click("#undo-archive");
      const first = (await rowsNow(page)).length;
      await page.click("#undo-second");
      u = await undoBar(page);
      check(tag + ": a second action replaces the bar", u && u.n === 1 && u.text.includes(ru ? "отмечен выполненным" : "marked done") && u.secs === (ru ? "2 с" : "2 s"), u);
      await page.click(".kit-undo button");
      await page.waitForTimeout(50);
      const rev = await page.evaluate(() => window.demo.reverses.slice()), acts = await page.evaluate(() => window.demo.acts);
      check(tag + ": only the second reverse runs; the first is never called", rev.length === 1 && rev[0] === acts && (await rowsNow(page)).length === first, { rev, acts });
      // lock (kitMenuClose) and the page going away end it
      await page.click("#undo-archive");
      await page.evaluate(() => kitMenuClose());
      check(tag + ": kitMenuClose() removes it", (await undoBar(page)) === null);
      await page.click("#undo-archive");
      await page.click("header [data-part=burger]");
      await page.click("#kit-menu [data-part=lock]");
      await page.waitForTimeout(50);
      check(tag + ": Lock (no typing) removes it", (await undoBar(page)) === null && (await page.evaluate(() => window.demo.locks)) === 1);
      await page.click("#undo-archive");
      await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      check(tag + ": pagehide removes it", (await undoBar(page)) === null);
      await page.click("#undo-archive");
      await page.evaluate(() => kitUndoClear());
      check(tag + ": kitUndoClear() removes it", (await undoBar(page)) === null);
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
    // "Undone." stays 3 seconds, an error 6; the default clock is 15 seconds
    const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
    await page.click("#undo-archive");
    let u = await undoBar(page);
    check("undo: 15 seconds unless a test says otherwise", u && u.secs === "15 s", u && u.secs);
    await page.click(".kit-undo button");
    await page.waitForTimeout(2800);
    const at28 = await undoBar(page);
    await page.waitForTimeout(400);
    check("undo: Undone. shows for 3 seconds", at28 && at28.text === "Undone." && (await undoBar(page)) === null, at28);
    await page.click("#undo-fail");
    await page.click(".kit-undo button");
    await page.waitForTimeout(5800);
    const at58 = await undoBar(page);
    await page.waitForTimeout(400);
    check("undo: an error shows for 6 seconds", at58 && at58.text === "Zz server said no." && (await undoBar(page)) === null, at58);
    const plain = await page.evaluate(() => { kitUndo({ text: "x", undo: () => Promise.reject(new Error("")), lang: "ru" }); document.querySelector(".kit-undo button").click(); return new Promise((r) => setTimeout(() => r(document.querySelector(".kit-undo").textContent), 30)); });
    check("undo: a failure without a message says Не удалось отменить.", plain === "Не удалось отменить.", plain);
    await page.evaluate(() => { kitUndo({ text: "Zz <b>x</b>", undo: () => {}, lang: "en" }); });
    await undoText(page);
    const markup = await page.evaluate(() => { const b = document.querySelector(".kit-undo"); return { tags: b.querySelectorAll("b").length, text: b.querySelector(".kit-undo-text").textContent }; });
    check("undo: text only, never markup", markup.tags === 0 && markup.text === "Zz <b>x</b>", markup);
    const ret = await page.evaluate(() => { const r = kitUndo({ text: "y", undo: () => {}, lang: "en" }); const ok = r.el === document.querySelector(".kit-undo") && typeof r.clear === "function"; r.clear(); return ok && !document.querySelector(".kit-undo"); });
    check("undo: kitUndo returns { el, clear }", ret === true);
    await ctx.close();
  });

  // ---- the undo bar for a screen reader, above a bar that comes late, above a panel's foot
  await group("undo-kit", async () => {
    for (const [width, lang] of [[390, "ru"], [1280, "en"]]) {
      const tag = "undo-kit " + width + " " + lang;
      const ru = lang === "ru";
      const { ctx, page, errors } = await open(browser, "lang=" + lang, { width });
      // announced: the live region goes into the page empty, and its text comes in a later turn
      await page.evaluate(() => {
        window.__said = [];
        const t0 = performance.now();
        new MutationObserver((list) => {
          for (const m of list) {
            for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains("kit-undo")) {
              window.__bar = n;
              window.__said.push({ what: "bar", at: performance.now() - t0, role: n.getAttribute("role"), live: n.getAttribute("aria-live"), text: n.querySelector(".kit-undo-text").textContent, parent: n.parentNode === document.body });
            }
            const host = m.target.nodeType === 1 ? m.target : m.target.parentElement;
            if (window.__bar && host && host.closest(".kit-undo-text") && window.__bar.contains(host)) window.__said.push({ what: "text", at: performance.now() - t0, text: window.__bar.querySelector(".kit-undo-text").textContent });
          }
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      await page.click("#undo-archive");
      const atOnce = await undoBarNow(page);
      await undoText(page);
      let said = await page.evaluate(() => window.__said.slice());
      const WORD = ru ? "отправлен в архив" : "archived";
      check(tag + ": the live region goes into the page empty (role=status, polite)", said.length >= 1 && said[0].what === "bar" && said[0].role === "status" && said[0].live === "polite" && said[0].text === "" && said[0].parent, said);
      check(tag + ": its text comes in a later turn, into the same region", said.length === 2 && said[1].what === "text" && said[1].text.includes(WORD) && said[1].at - said[0].at >= 50 && said[1].at - said[0].at < 600, said);
      check(tag + ": the button and the clock are there from the start", atOnce && atOnce.btn && atOnce.btn.text === (ru ? "Отменить" : "Undo") && /^15/.test(atOnce.secs || ""), atOnce);
      // what a screen reader is given: the text and the button by its name; the seconds and the rule are hidden
      const tree = await page.evaluate(() => {
        const b = document.querySelector(".kit-undo");
        const hidden = (n) => !!n.closest("[aria-hidden=true]");
        const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        const heard = [];
        while (w.nextNode()) if (w.currentNode.textContent.trim() && !hidden(w.currentNode.parentElement)) heard.push(w.currentNode.textContent.trim());
        const btn = b.querySelector("button");
        return { heard, secsHidden: hidden(b.querySelector(".kit-undo-secs")), ruleHidden: hidden(b.querySelector(".kit-undo-rule")), btnHidden: hidden(btn), btnName: btn.getAttribute("aria-label") || btn.textContent.trim(), tab: btn.tabIndex, barHidden: hidden(b), lang: b.lang };
      });
      check(tag + ": a screen reader gets the text and Undo, never the seconds", tree.heard.length === 2 && tree.heard[0].includes(WORD) && tree.heard[1] === (ru ? "Отменить" : "Undo") && tree.secsHidden && tree.ruleHidden && !tree.btnHidden && !tree.barHidden && tree.lang === lang, tree);
      const aria = await page.locator(".kit-undo").ariaSnapshot();
      check(tag + ": the accessibility tree has a status with the text and a button named Undo, and no seconds", /^- status/.test(aria) && aria.includes(WORD) && aria.includes('button "' + (ru ? "Отменить" : "Undo") + '"') && !/\d+\s*(s|с)\b/.test(aria.replace(/Zz brief \d+/g, "")), aria);
      check(tag + ": Undo has a name and takes the keyboard", tree.btnName === (ru ? "Отменить" : "Undo") && tree.tab === 0, tree);
      await page.focus("#bottom-btn");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(50);
      said = await page.evaluate(() => window.__said.slice());
      const last = said[said.length - 1];
      check(tag + ": Enter on Undo works, and the answer is a change in the same live region", (await page.evaluate(() => window.demo.reverses.length)) === 1 && last.what === "text" && last.text === (ru ? "Отменено." : "Undone.") && (await page.evaluate(() => window.__bar.isConnected && document.querySelectorAll(".kit-undo").length === 1)), said);
      // Undo pressed before the text has come: the bar still ends on its answer, never on the first text
      await page.evaluate(() => { kitUndoClear(); kitUndo({ text: "Zz early", undo: () => {}, lang: "en" }); document.querySelector(".kit-undo button").click(); });
      await page.waitForTimeout(250);
      const early = await undoBarNow(page);
      check(tag + ": Undo pressed before the text came still ends on Undone.", early && early.text === "Undone." && !early.btn, early);
      await page.evaluate(() => kitUndoClear());

      // a bar of the page that comes after the undo bar, grows and goes: the undo bar keeps clear of it
      await page.click("#undo-archive");
      const first = await undoBar(page);
      await page.evaluate(() => {
        const late = document.createElement("div");
        late.id = "zz-late";
        late.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:120px;z-index:30;background:#EEF1F7";
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn"; b.textContent = "Zz late";
        late.appendChild(b);
        document.getElementById("app").appendChild(late);
      });
      await page.waitForTimeout(450);
      const overLate = (p) => p.evaluate(() => { const u = document.querySelector(".kit-undo").getBoundingClientRect(), l = document.getElementById("zz-late"), b = document.getElementById("demo-bottom").getBoundingClientRect(); const lr = l ? l.getBoundingClientRect() : null; return { bar: [u.top, u.bottom], late: lr ? lr.top : null, page: b.top, vh: innerHeight }; });
      let g = await overLate(page);
      check(tag + ": a bottom bar that comes late is not covered", g.bar[1] <= g.late + 0.5 && g.bar[1] < first.box.b - 20 && g.bar[0] >= 0, { g, first: first.box });
      await page.evaluate(() => { document.getElementById("zz-late").style.height = "200px"; });
      await page.waitForTimeout(450);
      g = await overLate(page);
      check(tag + ": nor when it grows", g.bar[1] <= g.late + 0.5 && g.late === g.vh - 200, g);
      await page.evaluate(() => document.getElementById("zz-late").remove());
      await page.waitForTimeout(450);
      g = await overLate(page);
      check(tag + ": when it goes, the undo bar comes back down to the page's own bar", Math.abs(g.bar[1] - first.box.b) < 0.5 && g.bar[1] <= g.page + 0.5, { g, first: first.box });

      // a side panel with a foot at the window's bottom: the undo bar is above the panel (z-index) and clear of the foot
      await page.evaluate(() => {
        const wrap = document.createElement("div");
        wrap.className = "panel-wrap"; wrap.id = "zz-panel";
        const scrim = document.createElement("div"); scrim.className = "panel-scrim";
        const panel = document.createElement("div"); panel.className = "panel";
        const tall = document.createElement("div"); tall.style.height = "1600px"; tall.textContent = "Zz panel";
        const foot = document.createElement("div");
        foot.id = "zz-foot";
        foot.style.cssText = "position:sticky;bottom:-24px;margin:0 -24px -24px;padding:12px 24px;background:#FFFFFF;border-top:1px solid #D3DCE9";
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn primary"; b.id = "zz-foot-btn"; b.textContent = "Zz save";
        foot.appendChild(b);
        panel.appendChild(tall); panel.appendChild(foot);
        wrap.appendChild(scrim); wrap.appendChild(panel);
        document.body.insertBefore(wrap, document.querySelector(".kit-undo"));
      });
      await page.waitForTimeout(450);
      const pf = await page.evaluate(() => {
        const u = document.querySelector(".kit-undo"), ur = u.getBoundingClientRect(), f = document.getElementById("zz-foot").getBoundingClientRect(), b = document.getElementById("zz-foot-btn").getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        const top = document.elementFromPoint(ur.left + ur.width / 2, ur.top + ur.height / 2);
        return { bar: [ur.top, ur.bottom], foot: [f.top, f.bottom], vh: innerHeight, hit: hit && hit.id, barOnTop: !!(top && top.closest(".kit-undo")), z: [getComputedStyle(u).zIndex, getComputedStyle(document.getElementById("zz-panel")).zIndex] };
      });
      check(tag + ": the panel's foot is at the window's bottom (the fixture)", Math.abs(pf.foot[1] - pf.vh) < 1 && pf.foot[0] > pf.vh / 2, pf);
      check(tag + ": the undo bar is above an open panel and clear of its foot's buttons", pf.bar[1] <= pf.foot[0] + 0.5 && pf.hit === "zz-foot-btn" && pf.barOnTop && pf.z.join() === "105,100", pf);
      await page.evaluate(() => { document.getElementById("zz-panel").remove(); kitUndoClear(); });
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // ---- focus after a confirm whose opener the page has redrawn
  await group("refocus", async () => {
    const { ctx, page, errors } = await open(browser, "lang=en", { width: 1280 });
    const where = () => page.evaluate(() => { const a = document.activeElement; return { tag: a.tagName, id: a.id, connected: a.isConnected, same: a === window.__opener, tabindex: a.getAttribute("tabindex") }; });
    // the opener is still there: focus returns to it, as before
    await page.click("#open-plain");
    await page.evaluate(() => { window.__opener = document.getElementById("open-plain"); });
    await page.keyboard.press("Escape");
    let w = await where();
    check("refocus: an opener still in the page gets the focus back", w.id === "open-plain" && w.same, w);
    // redrawn behind the confirm: the button drawn again under the same id gets it
    for (const how of ["Escape", "cancel", "ok"]) {
      await page.click("#open-plain");
      await page.evaluate(() => { window.__opener = document.getElementById("open-plain"); window.demo.render(); });
      if (how === "Escape") await page.keyboard.press("Escape");
      else { await page.waitForTimeout(GUARD); await page.click(".kit-dlg " + (how === "ok" ? "[data-kit-ok]" : "[data-kit-cancel]")); }
      w = await where();
      check("refocus: opener redrawn, closed by " + how + ": focus goes to the button now under its id", w.id === "open-plain" && w.connected && !w.same && (await dialogs(page)) === 0, w);
    }
    // the usual case: the confirm is answered, and only then does the tool draw the page again (the opener that took
    // the focus back is thrown away a moment later)
    await page.click("#open-plain"); await page.waitForTimeout(GUARD);
    await page.evaluate(() => { window.__opener = document.getElementById("open-plain"); document.querySelector(".kit-dlg [data-kit-ok]").click(); window.demo.render(); });
    await page.waitForTimeout(60);
    w = await where();
    check("refocus: the page drawn again right after the answer: focus goes to the button now under the opener's id", w.id === "open-plain" && w.connected && !w.same, w);
    // focus the person moved on purpose in that moment is left alone
    await page.click("#open-plain"); await page.waitForTimeout(GUARD);
    await page.evaluate(() => { document.querySelector(".kit-dlg [data-kit-ok]").click(); window.demo.render(); document.getElementById("open-danger").focus(); });
    await page.waitForTimeout(60);
    w = await where();
    check("refocus: focus placed elsewhere right after the answer stays there", w.id === "open-danger", w);
    // an opener without an id that is gone: the page's main content
    const gone = async (id) => {
      await page.evaluate((id) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn"; b.textContent = "Zz once";
        if (id) b.id = id;
        b.addEventListener("click", () => window.demo.ask("plain"));
        document.getElementById("more").appendChild(b);
        window.__opener = b;
        b.focus(); b.click();
        b.remove();
      }, id);
      await page.keyboard.press("Escape");
      return where();
    };
    w = await gone("");
    check("refocus: opener gone, no id: focus goes to the main content, not to nothing", w.tag === "MAIN" && w.tabindex === "-1" && (await dialogs(page)) === 0, w);
    w = await gone("zz-once");
    check("refocus: opener gone, its id nowhere: the main content again", w.tag === "MAIN", w);
    // a second dialog replacing the first keeps the first's opener, and its id
    await page.click("#open-danger");
    await page.evaluate(() => { window.demo.ask("plain"); window.__opener = document.getElementById("open-danger"); window.demo.render(); });
    await page.keyboard.press("Escape");
    w = await where();
    check("refocus: a second dialog over the first returns to the first's opener, redrawn", w.id === "open-danger" && w.connected && !w.same, w);
    // no main content at all: nothing breaks
    const none = await page.evaluate(() => {
      const b = document.createElement("button");
      b.type = "button";
      document.body.appendChild(b);
      b.focus();
      for (const m of document.querySelectorAll("main")) m.remove();
      const p = window.kitConfirm({ title: "Zz", ok: "Zz go", lang: "en" });
      b.remove();
      kitConfirmCancel();
      const d = kitDialog({ title: "Zz 2", lang: "en" });
      d.close();
      return p.then((v) => ({ v, tag: document.activeElement.tagName, dlg: document.querySelectorAll(".kit-dlg-wrap").length }));
    });
    check("refocus: with no opener and no main content the dialog still closes cleanly", none.v === false && none.dlg === 0 && none.tag === "BODY", none);
    check("refocus: no page errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ---- closed or replaced while still opening: the focus moves into the dialog at once, and a blur or change handler of
  // the field being left runs in the middle of it
  await group("early close", async () => {
    const { ctx, page, errors } = await open(browser, "lang=en", { width: 1280 });
    const state = () => page.evaluate(() => {
      const a = document.activeElement, box = document.querySelector(".kit-dlg"), ok = document.querySelector(".kit-dlg [data-kit-ok]"), r = ok && ok.getBoundingClientRect();
      return { said: window.__said, dlg: document.querySelectorAll(".kit-dlg-wrap").length, title: box && box.querySelector(".kit-dlg-title").textContent, focusIn: !!box && box.contains(a),
        onTop: !!ok && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === ok, inert: document.querySelectorAll("[inert]").length, open: kitDlgOpen() };
    });
    // the note left with something typed (a real change event), the confirm opened from there; what runs in the middle: how
    const leave = async (type, how) => {
      await page.click("#note");
      await page.keyboard.type("Zz");
      await page.evaluate(([type, how]) => {
        window.__said = {};
        const say = (k) => (v) => { window.__said[k] = v; };
        const act = { cancel: () => kitConfirmCancel(), menu: () => kitMenuClose(), confirm: () => kitConfirm({ title: "Zz second", ok: "Do it", lang: "en" }).then(say("second")), dialog: () => { kitDialog({ title: "Zz second", lang: "en", onClose: say("second") }); } }[how];
        document.getElementById("note").addEventListener(type, act, { once: true });
        try { kitConfirm({ title: "Zz first", ok: "Do it", lang: "en" }).then(say("first"), (e) => say("first")("error: " + e.message)); } catch (e) { window.__said.first = "threw: " + e.message; }
      }, [type, how]);
      await page.waitForTimeout(30);
      return state();
    };
    for (const [type, how] of [["blur", "cancel"], ["change", "menu"]]) {
      const s = await leave(type, how);
      check("early close: a " + type + " handler that closes the confirm (" + how + "): it is closed, answered false, and the page is free", s.said.first === false && s.dlg === 0 && s.inert === 0 && !s.open, s);
    }
    for (const type of ["blur", "change"]) {
      let s = await leave(type, "confirm");
      check("early close: a " + type + " handler that opens a second confirm: the first is answered false, the second alone is open, on top and has the focus", s.said.first === false && !("second" in s.said) && s.dlg === 1 && s.title === "Zz second" && s.focusIn && s.onTop && s.open, s);
      if (type === "blur") { await page.waitForTimeout(GUARD); await page.click(".kit-dlg [data-kit-ok]"); }
      else await page.evaluate(() => kitConfirmCancel());
      await page.waitForTimeout(30);
      s = await state();
      check("early close: then the second is answered too (" + (type === "blur" ? "its verb: true" : "a lock: false") + ") and the page is free", s.said.second === (type === "blur") && s.dlg === 0 && s.inert === 0 && !s.open, s);
    }
    let s = await leave("change", "dialog");
    check("early close: a plain dialog in place of the confirm", s.said.first === false && s.dlg === 1 && s.title === "Zz second" && s.focusIn, s);
    await page.keyboard.press("Escape");
    s = await state();
    check("early close: it closes as usual", s.said.second === "escape" && s.dlg === 0 && s.inert === 0, s);
    check("early close: no page errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ---- unsaved typing: every way out of the kit's bar asks once
  await group("unsaved", async () => {
    for (const [width, lang] of [[390, "ru"], [1280, "en"]]) {
      const tag = "unsaved " + width + " " + lang;
      const ru = lang === "ru";
      const TITLE = ru ? "Закрыть без сохранения?" : "Leave without saving?";
      const STAY = ru ? "Остаться" : "Stay", LEAVE = ru ? "Закрыть" : "Leave";
      const dialogsSeen = [];
      const fresh = async () => {
        const o = await open(browser, "lang=" + lang, { width });
        o.page.on("dialog", (d) => { dialogsSeen.push(d.type()); d.dismiss().catch(() => {}); });
        await countAsks(o.page);
        return o;
      };
      const burgerOpen = (page) => page.click("header [data-part=burger]");

      // nothing typed: every way out goes at once, beforeunload is not prevented
      let { ctx, page, errors } = await fresh();
      check(tag + ": nothing typed: beforeunload is not prevented", (await unloadPrevented(page)) === false);
      await page.click("#sheet-close");
      await page.waitForTimeout(50);
      check(tag + ": nothing typed: the sheet's Close closes at once", (await asked(page)) === 0 && (await page.evaluate(() => window.demo.closes)) === 1);
      await page.click("#sheet-open");
      await burgerOpen(page);
      await page.click("#kit-menu [data-part=sections] a >> nth=1");
      await page.waitForFunction(() => location.hash === "#/archive");
      check(tag + ": nothing typed: a section goes at once", (await asked(page)) === 0);
      await page.click("header [data-part=brand]");
      await page.waitForURL(BASE + "ui/").catch(() => {});
      check(tag + ": nothing typed: the wordmark goes at once (a question would hold it), no browser warning", page.url() === BASE + "ui/" && dialogsSeen.length === 0, { url: page.url(), dialogsSeen });
      await ctx.close();

      // with typing: each way out asks once; Stay keeps everything
      ({ ctx, page, errors } = await fresh());
      await typeNote(page, "Zz typed");
      check(tag + ": typing: beforeunload is prevented", (await unloadPrevented(page)) === true);
      // [name, how, Stay also gives back the focus and the caret, shown at this width]
      const ways = [
        ["the wordmark", async () => page.click("header [data-part=brand]"), true, true],
        ["Lock in the bar", async () => page.click("header [data-part=lock]"), true, width > 599],
        ["a switch link in the bar", async () => page.click("header [data-demo=swlink]"), true, width > 599],
        ["a tool in the menu", async () => { await burgerOpen(page); await page.click("#kit-menu [data-kit-key=\"tool:crm\"]"); }, true, true],
        ["a section in the menu", async () => { await burgerOpen(page); await page.click("#kit-menu [data-part=sections] a >> nth=1"); }, true, true],
        ["a switch link in the menu", async () => { await burgerOpen(page); await page.click("#kit-menu [data-demo=swlink]"); }, true, width <= 599],
        ["Lock in the menu", async () => { await burgerOpen(page); await page.click("#kit-menu [data-part=lock]"); }, true, true],
        ["the sheet's Close", async () => page.click("#sheet-close"), true, true]
      ];
      for (const [name, go, focusBack, shown] of ways) {
        if (!shown) continue;
        const n0 = await asked(page);
        await go();
        await asking(page);
        const qd = await question(page);
        check(tag + ": " + name + " asks", qd && qd.title === TITLE && qd.body === (ru ? "Введённое не сохранено." : "What you typed is not saved."), qd);
        check(tag + ": " + name + ": Stay (focused, cancelling), then Leave (not danger)", qd && qd.btns.length === 2 && qd.btns[0].text === STAY && qd.btns[0].cancel && qd.btns[1].text === LEAVE && qd.btns[1].ok && qd.btns[1].cls === "btn primary" && qd.focus === STAY, qd);
        await page.click(".kit-dlg [data-kit-cancel]");
        await answered(page);
        const st = await noteState(page);
        const d = await page.evaluate(() => ({ url: location.href, locks: window.demo.locks, leaves: window.demo.leaves.length, closes: window.demo.closes, dlg: document.querySelectorAll(".kit-dlg-wrap").length }));
        check(tag + ": " + name + ": asked once; Stay stays, nothing else is asked", (await asked(page)) === n0 + 1 && d.dlg === 0 && d.url === PAGE + "?lang=" + lang && d.locks === 0 && d.leaves === 0 && d.closes === 0, d);
        check(tag + ": " + name + ": Stay keeps the text" + (focusBack ? ", the caret and the focus" : ""), st.value === "Zz typed" && (!focusBack || (st.focus && st.caret === 3 && st.end === 3)), st);
        if (!focusBack) await page.evaluate(() => { const n = document.getElementById("note"); n.focus(); n.setSelectionRange(3, 3); });
      }
      // the language does not ask
      await burgerOpen(page);
      await page.click("#kit-menu [data-kit-key='lang:" + (ru ? "en" : "ru") + "']");
      await page.waitForTimeout(30);
      check(tag + ": a change of language does not ask", (await page.evaluate(() => document.querySelectorAll(".kit-dlg-wrap").length)) === 0 && (await noteState(page)).value === "Zz typed");
      await page.click("#kit-menu [data-kit-key='lang:" + lang + "']");
      await page.keyboard.press("Escape");
      // two fast clicks: one question
      const n1 = await asked(page);
      await page.dblclick("header [data-part=brand]");
      await page.waitForTimeout(400);
      check(tag + ": two fast clicks on the wordmark give one question", (await asked(page)) === n1 + 1 && (await page.evaluate(() => document.querySelectorAll(".kit-dlg-wrap").length)) === 1, await asked(page));
      const same = await page.evaluate(() => kitUnsavedAsk("en") === kitUnsavedAsk("en"));
      check(tag + ": kitUnsavedAsk returns the open question's promise", same === true && (await asked(page)) === n1 + 1);
      await page.keyboard.press("Escape");
      // Leave on the sheet's Close discards and closes; then nothing asks and beforeunload is free
      await page.click("#sheet-close");
      await page.waitForTimeout(350);
      await page.click(".kit-dlg [data-kit-ok]");
      await answered(page);
      let d = await page.evaluate(() => ({ closes: window.demo.closes, hidden: document.getElementById("sheet").hidden, value: document.getElementById("note").value }));
      check(tag + ": Leave on the sheet's Close closes it and drops the text", d.closes === 1 && d.hidden && d.value === "", d);
      check(tag + ": then beforeunload is not prevented", (await unloadPrevented(page)) === false);
      // a save: nothing dirty
      await page.click("#sheet-open");
      await typeNote(page, "Zz kept");
      await page.click("#note-save");
      check(tag + ": after a save beforeunload is not prevented", (await unloadPrevented(page)) === false);
      const n2 = await asked(page);
      await page.click("#sheet-close");
      await page.waitForTimeout(30);
      check(tag + ": after a save the sheet's Close does not ask", (await asked(page)) === n2 && (await page.evaluate(() => document.getElementById("sheet").hidden)));
      await page.click("#sheet-open");
      // with the tool's beforeLeave: unsaved first, then the tool's; a no from either stays
      await page.fill("#note", "Zz again");
      await page.evaluate(() => { window.demo.leave = false; window.demo.leaves.length = 0; });
      await page.click("header [data-part=brand]");
      await asking(page);
      check(tag + ": the unsaved question comes first (the tool is not asked yet)", (await page.evaluate(() => window.demo.leaves.length)) === 0 && (await question(page)) !== null);
      await page.waitForTimeout(350);
      await page.click(".kit-dlg [data-kit-ok]");
      await page.waitForFunction(() => window.demo.leaves.length >= 1, null, { timeout: 3000 }).catch(() => {});
      d = await page.evaluate(() => ({ leaves: window.demo.leaves.slice(), url: location.href }));
      check(tag + ": Leave, then the tool says no: stays", d.leaves.length === 1 && d.url === PAGE + "?lang=" + lang, d);
      check(tag + ": ... and beforeunload is prevented again", (await unloadPrevented(page)) === true);
      await page.evaluate(() => { window.demo.leave = true; });
      await page.click("header [data-part=brand]");
      await asking(page);
      await page.click(".kit-dlg [data-kit-cancel]");
      await answered(page);
      check(tag + ": Stay: the tool is not asked", (await page.evaluate(() => window.demo.leaves.length)) === 1);
      // Leave, the tool says yes: goes, with no browser warning on top
      await page.click("header [data-part=brand]");
      await page.waitForTimeout(350);
      await page.click(".kit-dlg [data-kit-ok]");
      await page.waitForURL(BASE + "ui/").catch(() => {});
      check(tag + ": Leave goes (wordmark), no browser warning on top", page.url() === BASE + "ui/" && dialogsSeen.length === 0, { url: page.url(), dialogsSeen });
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();

      // Leave on a tool in the menu, and on Lock
      ({ ctx, page, errors } = await fresh());
      await typeNote(page, "Zz typed");
      await burgerOpen(page);
      await page.click("#kit-menu [data-kit-key=\"tool:crm\"]");
      await page.waitForTimeout(350);
      await page.click(".kit-dlg [data-kit-ok]");
      await page.waitForURL(BASE + "ui/crm/").catch(() => {});
      check(tag + ": Leave goes (a tool in the menu), no browser warning", page.url() === BASE + "ui/crm/" && dialogsSeen.length === 0, { url: page.url(), dialogsSeen });
      await ctx.close();
      ({ ctx, page, errors } = await fresh());
      await typeNote(page, "Zz typed");
      await burgerOpen(page);
      await page.click("#kit-menu [data-part=lock]");
      await page.waitForTimeout(350);
      await page.click(".kit-dlg [data-kit-ok]");
      await page.waitForFunction(() => window.demo.locks >= 1, null, { timeout: 3000 }).catch(() => {});
      check(tag + ": Leave on Lock locks", (await page.evaluate(() => window.demo.locks)) === 1);
      // the Leave covered only that way out: the text is still there, so closing the tab warns again
      await page.waitForTimeout(1200);
      check(tag + ": after Leave on Lock, with the text still there, beforeunload is prevented again", (await noteState(page)).value === "Zz typed" && (await unloadPrevented(page)) === true);
      dialogsSeen.length = 0;
      await page.close({ runBeforeUnload: true });
      await new Promise((r) => setTimeout(r, 300));
      check(tag + ": ... and closing the tab shows the browser's warning", dialogsSeen.join() === "beforeunload", dialogsSeen);
      await ctx.close();
    }
    // the browser's own warning while typing, and none after a save
    for (const saved of [false, true]) {
      const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
      const seen = [];
      page.on("dialog", (d) => { seen.push(d.type()); d.accept().catch(() => {}); });
      await typeNote(page, "Zz typed");
      if (saved) await page.click("#note-save");
      await page.close({ runBeforeUnload: true });
      await new Promise((r) => setTimeout(r, 300));
      check("unsaved: closing the tab " + (saved ? "after a save shows no warning" : "while typing shows the browser's warning"), saved ? seen.length === 0 : seen.join() === "beforeunload", seen);
      await ctx.close();
    }
    // a lock the sign-in code starts itself (Lock in another tab, the idle lock) takes the page away without the browser's
    // warning, typing or not: the page does not stay under the cover with the session already dropped
    for (const how of ["another tab", "idle"]) {
      const { ctx, page, errors } = await open(browser, "lang=en", { width: 1280 });
      const seen = [];
      page.on("dialog", (d) => { seen.push(d.type()); d.dismiss().catch(() => {}); });
      const adopted = await page.evaluate(() => {
        localStorage.setItem("delardi_session", JSON.stringify({ token: "zz-token-" + "x".repeat(40), name: "Zz Tessa Test", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { tasks: true } }));
        localStorage.setItem("delardi_last_active", String(Date.now()));
        return kitHubAdopt("tasks", "zz_tasks_session");
      });
      await typeNote(page, "Zz typed");
      check("unsaved: hub lock (" + how + "): the page is on the shared session, with typing", adopted === true && (await unloadPrevented(page)) === true);
      const left = page.waitForURL((u) => u.pathname === "/delardi-board/ui/", { timeout: 4000 }).then(() => true, () => false);
      if (how === "another tab") {
        const other = await ctx.newPage();
        await other.goto(PAGE + "?other=1");
        await other.evaluate(() => localStorage.removeItem("delardi_session"));
      } else {
        await page.evaluate(() => { localStorage.setItem("delardi_last_active", String(Date.now() - 31 * 60000)); kitHubIdleCheck(); });
      }
      const went = await left;
      await new Promise((r) => setTimeout(r, 300));
      check("unsaved: hub lock (" + how + "): no browser warning, the page goes to the sign-in", went && seen.length === 0, { url: page.url(), seen });
      check("unsaved: hub lock (" + how + "): no page errors", errors.length === 0, errors);
      await ctx.close();
    }
    // kitUnsaved(null) switches it off
    const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
    await typeNote(page, "Zz typed");
    const off = await page.evaluate(async () => { kitUnsaved(null); const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return { prevented: e.defaultPrevented, go: await kitUnsavedAsk("en"), dlg: document.querySelectorAll(".kit-dlg-wrap").length }; });
    check("unsaved: kitUnsaved(null): nothing asks", off.prevented === false && off.go === true && off.dlg === 0, off);
    await ctx.close();
  });

  // ---- the browser's Back while typing (kitUnsavedBack), with real history
  await group("back", async () => {
    for (const lang of ["en", "ru"]) {
      const tag = "back " + lang;
      const FROM = PAGE + "?from=1";
      const { ctx, page, errors } = await open(browser, "lang=" + lang, { width: 390 });
      const seen = [];
      page.on("dialog", (d) => { seen.push(d.type()); d.dismiss().catch(() => {}); });
      await page.goto(FROM);
      await page.goto(PAGE + "?lang=" + lang);
      await page.waitForSelector("#open-plain");
      await countAsks(page);
      // nothing typed: Back goes at once
      await page.goBack().catch(() => {});
      await page.waitForURL(FROM).catch(() => {});
      check(tag + ": nothing typed: Back goes at once", page.url() === FROM, page.url());
      await page.goto(PAGE + "?lang=" + lang);
      await page.waitForSelector("#open-plain");
      await countAsks(page);
      await typeNote(page, "Zz typed");
      await armed(page);
      const h0 = await page.evaluate(() => ({ url: location.href, len: history.length }));
      await page.goBack().catch(() => {});
      await asking(page);
      const qd = await question(page);
      check(tag + ": Back asks", qd && qd.title === (lang === "ru" ? "Закрыть без сохранения?" : "Leave without saving?") && (await asked(page)) === 1, qd);
      await page.click(".kit-dlg [data-kit-cancel]");
      await answered(page);
      const h1 = await page.evaluate(() => ({ url: location.href, len: history.length }));
      const st = await noteState(page);
      check(tag + ": Stay keeps the address and the history length", h1.url === h0.url && h1.len === h0.len, { h0, h1 });
      check(tag + ": Stay keeps the text, the caret and the focus", st.value === "Zz typed" && st.focus && st.caret === 3, st);
      // asked again on the next Back; Leave goes back once, to where Back goes
      await page.goBack().catch(() => {});
      await asking(page);
      check(tag + ": the next Back asks again", (await asked(page)) === 2 && (await question(page)) !== null);
      await page.waitForTimeout(300);
      await page.click(".kit-dlg [data-kit-ok]");
      await page.waitForURL(FROM).catch(() => {});
      check(tag + ": Leave goes back once, with no browser warning", page.url() === FROM && seen.length === 0, { url: page.url(), seen });
      check(tag + ": no page errors", errors.length === 0, errors);
      // after a save: one Back goes, the guard is not felt
      await page.goto(PAGE + "?lang=" + lang);
      await page.waitForSelector("#open-plain");
      await typeNote(page, "Zz saved");
      await page.click("#note-save");
      await page.goBack().catch(() => {});
      await page.waitForURL(FROM).catch(() => {});
      await page.waitForTimeout(100);
      check(tag + ": after a save one Back goes", page.url() === FROM, page.url());
      await ctx.close();
    }
    // a change made by a click alone (the "Urgent" toggle: no input, no change event): Back asks all the same; Stay keeps
    // the address, the history and the change; Leave drops it and goes back once
    for (const lang of ["en", "ru"]) {
      const tag = "back after a click " + lang;
      const FROM = PAGE + "?from=1";
      const { ctx, page, errors } = await open(browser, "lang=" + lang, { width: 390 });
      const seen = [];
      page.on("dialog", (d) => { seen.push(d.type()); d.dismiss().catch(() => {}); });
      await page.goto(FROM);
      await page.goto(PAGE + "?lang=" + lang);
      await page.waitForSelector("#open-plain");
      await countAsks(page);
      await page.click("#note-urgent");
      await armed(page);
      const urgent = () => page.evaluate(() => document.getElementById("note-urgent").getAttribute("aria-pressed"));
      check(tag + ": the click alone makes the sheet unsaved", (await urgent()) === "true" && (await unloadPrevented(page)) === true);
      const h0 = await page.evaluate(() => ({ url: location.href, len: history.length }));
      await page.goBack({ timeout: 3000 }).catch(() => {});
      await page.waitForFunction(() => document.querySelectorAll(".kit-dlg-wrap").length > 0 || !window.demo, null, { timeout: 2000 }).catch(() => {});
      const qd = await page.evaluate(() => !!window.demo) ? await question(page) : null;
      check(tag + ": Back asks", qd !== null && qd.title === (lang === "ru" ? "Закрыть без сохранения?" : "Leave without saving?") && (await asked(page)) === 1, { url: page.url(), qd });
      if (!qd) { await ctx.close(); continue; }
      await page.click(".kit-dlg [data-kit-cancel]");
      await page.waitForFunction(() => !document.querySelector(".kit-dlg-wrap"));
      const h1 = await page.evaluate(() => ({ url: location.href, len: history.length }));
      check(tag + ": Stay keeps the address, the history length and the change", h1.url === h0.url && h1.len === h0.len && (await urgent()) === "true", { h0, h1 });
      await page.goBack({ timeout: 3000 }).catch(() => {});
      await page.waitForFunction(() => document.querySelectorAll(".kit-dlg-wrap").length > 0);
      check(tag + ": the next Back asks again", (await asked(page)) === 2);
      await page.waitForTimeout(GUARD);
      await page.click(".kit-dlg [data-kit-ok]");
      await page.waitForURL(FROM).catch(() => {});
      check(tag + ": Leave goes back once, with no browser warning", page.url() === FROM && seen.length === 0, { url: page.url(), seen });
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
    // two quick Backs while the question is open: both are held; Stay keeps the address and the history, Leave goes back
    // once from where the person was. Before the page: another document, or the same page without the section.
    for (const [lang, hash] of [["en", false], ["ru", false], ["en", true], ["ru", true]]) {
      const tag = "back twice " + lang + (hash ? " (a section)" : "");
      const FROM = PAGE + "?from=1", HOME = PAGE + "?lang=" + lang;
      const { ctx, page, errors } = await open(browser, "lang=" + lang, { width: 390 });
      const seen = [];
      page.on("dialog", (d) => { seen.push(d.type()); d.dismiss().catch(() => {}); });
      await page.goto(FROM);
      await page.goto(HOME);
      await page.waitForSelector("#open-plain");
      if (hash) {
        await page.click("header [data-part=burger]");
        await page.click("#kit-menu [data-part=sections] a >> nth=1");
        await page.waitForFunction(() => location.hash === "#/archive");
      }
      await countAsks(page);
      await typeNote(page, "Zz typed");
      await armed(page);
      const h0 = await page.evaluate(() => ({ url: location.href, len: history.length }));
      // each Back is followed until the page has seen it (one more popstate) and holds it again: one question open and
      // the guard step back in place at the same address
      await page.evaluate(() => { window.__pops = 0; window.addEventListener("popstate", () => { window.__pops++; }); });
      const held = (n) => page.waitForFunction((a) => window.__pops >= a.n && document.querySelectorAll(".kit-dlg-wrap").length === 1 &&
        !!(history.state && history.state.kitUnsavedGuard) && location.href === a.url, { n, url: h0.url }, { timeout: 3000 }).catch(() => {});
      const twice = async () => {
        const n = await page.evaluate(() => window.__pops);
        await page.goBack({ timeout: 3000 }).catch(() => {});
        await held(n + 1);
        await page.goBack({ timeout: 3000 }).catch(() => {});
        await held(n + 2);
      };
      await twice();
      const s0 = await page.evaluate(() => (window.demo ? { url: location.href, len: history.length, dlg: document.querySelectorAll(".kit-dlg-wrap").length, value: document.getElementById("note").value } : null));
      check(tag + ": two Backs give one question, and the address is held", s0 && (await asked(page)) === 1 && s0.dlg === 1 && s0.url === h0.url && s0.value === "Zz typed" && seen.length === 0, { s0, h0, seen });
      if (!s0) { await ctx.close(); continue; }
      await page.click(".kit-dlg [data-kit-cancel]");
      await answered(page);
      const h1 = await page.evaluate(() => ({ url: location.href, len: history.length }));
      const st = await noteState(page);
      check(tag + ": Stay keeps the address and the history length", h1.url === h0.url && h1.len === h0.len, { h0, h1 });
      check(tag + ": Stay keeps the text, the caret and the focus", st.value === "Zz typed" && st.focus && st.caret === 3, st);
      await twice();
      check(tag + ": two Backs again: one question", (await asked(page)) === 2 && (await page.evaluate(() => document.querySelectorAll(".kit-dlg-wrap").length)) === 1);
      await page.waitForTimeout(300);
      await page.click(".kit-dlg [data-kit-ok]");
      const want = hash ? HOME : FROM;
      await page.waitForURL(want).catch(() => {});
      await page.waitForTimeout(300);
      check(tag + ": Leave goes back once from where the person was, with no browser warning", page.url() === want && seen.length === 0, { url: page.url(), want, seen });
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
    // a Back while the bar's question (Lock) is open: held, and only that way out goes on Leave
    for (const answer of ["stay", "leave"]) {
      const tag = "back during Lock's question (" + answer + ")";
      const { ctx, page, errors } = await open(browser, "lang=en", { width: 1280 });
      await page.goto(PAGE + "?from=1");
      await page.goto(PAGE + "?lang=en");
      await page.waitForSelector("#open-plain");
      await countAsks(page);
      await typeNote(page, "Zz typed");
      await armed(page);
      const h0 = await page.evaluate(() => ({ url: location.href, len: history.length }));
      await page.click("header [data-part=lock]");
      await asking(page);
      await page.evaluate(() => { window.__pops = 0; window.addEventListener("popstate", () => { window.__pops++; }); });
      await page.goBack({ timeout: 3000 }).catch(() => {});
      await page.waitForFunction((url) => window.__pops >= 1 && document.querySelectorAll(".kit-dlg-wrap").length === 1 && !!(history.state && history.state.kitUnsavedGuard) && location.href === url, h0.url, { timeout: 3000 }).catch(() => {});
      const s0 = await page.evaluate(() => ({ url: location.href, dlg: document.querySelectorAll(".kit-dlg-wrap").length }));
      check(tag + ": one question, the address is held", (await asked(page)) === 1 && s0.dlg === 1 && s0.url === h0.url, s0);
      await page.waitForTimeout(300);
      await page.click(".kit-dlg " + (answer === "stay" ? "[data-kit-cancel]" : "[data-kit-ok]"));
      await page.waitForFunction((stay) => !window.demo || (!document.querySelector(".kit-dlg-wrap") && (stay || window.demo.locks >= 1)), answer === "stay", { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(300);   // and nothing more happens (no navigation of the Back's own)
      const d = await page.evaluate(() => (window.demo ? { url: location.href, len: history.length, locks: window.demo.locks, backLeaves: window.demo.backLeaves, value: document.getElementById("note").value } : { url: location.href }));
      const ok = answer === "stay" ? d.locks === 0 : d.locks === 1;
      check(tag + ": " + (answer === "stay" ? "nothing happens" : "Lock locks, and the Back adds no navigation of its own") + "; address and history as before", ok && d.backLeaves === 0 && d.url === h0.url && d.len === h0.len && d.value === "Zz typed", { d, h0 });
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
    // a section left with Leave, then Back: no question for text already dropped, and Back walks the sections
    const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
    await countAsks(page);
    await typeNote(page, "Zz typed");
    await page.click("header [data-demo=swlink]");
    await page.waitForTimeout(350);
    await page.click(".kit-dlg [data-kit-ok]");
    await page.waitForFunction(() => location.hash === "#/archive");
    await page.goBack().catch(() => {});
    await page.waitForFunction(() => location.hash === "", null, { timeout: 3000 }).catch(() => {});
    const d = await page.evaluate(() => ({ hash: location.hash, dlg: document.querySelectorAll(".kit-dlg-wrap").length }));
    check("back: after Leave on a section, Back returns to the list without asking", d.hash === "" && d.dlg === 0 && (await asked(page)) === 1, d);
    await ctx.close();
  });

  await browser.close();
  console.log(pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.log("FAIL crashed: " + e.message); console.log(pass + " passed, " + (fail + 1) + " failed"); process.exit(1); });
