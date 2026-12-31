// The Labels checks: the preview of the tags, what of it goes on paper, the question after the print window, and the record
// of what was printed. (node qa/test.js printing)
const { mock, check, setup, login, loaded, HOME, signInAgain, still, callsOf, postedOf, rowsOf, words, toastText, gates, handedOver, noHScroll, shot } = require("./lib");
const { pdfSheets } = require("../../../qa/lib/pdf.cjs");
const STATES = require("./states");

const wide = { width: 1280, height: 800 };
const MM = 96 / 25.4, PT = 72 / 25.4;                    // CSS pixels and points in a millimetre
const SIZE = { tag_58x31: [58, 31], dumbbell_56x13: [56, 13] };
const PRINTER = (name) => `Choose the printer "${name}" in the print window. Printing is done on the PC with the tag printer.`;
const NOT_ON_FILE = "A piece in this batch is not on file with that code. Load the list again.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const flat = (s) => String(s).replace(/\s+/g, "");
// The day a print of this moment is recorded on, as the page writes a day (the boutique's day).
function today() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return Number(p.day) + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(p.month) - 1] + " " + p.year;
}

// ------------------------------------------------------------------------------------------------------------ the moves
const idOf = (serial) => mock.pieces.find((p) => p.serial === serial).piece_id;
const which = async (page, w) => { await page.click(`#which [data-which="${w}"]`); await still(page); };
const layout = (page, id) => page.click(`#layout [data-layout="${id}"]`);
// Ticks the first n rows of the list, or the rows of these serials.
async function tick(page, what) {
  const ids = typeof what === "number" ? (await rowsOf(page)).slice(0, what).map((r) => r.id) : what.map(idOf);
  for (const id of ids) await page.click(`#pieces tbody tr[data-id="${id}"] .c-pick label`);
}
const picked = async (page) => (await rowsOf(page)).filter((r) => r.picked).map((r) => r.serial);
const chosen = (page) => page.evaluate(() => chosenList().map((p) => p.serial));
async function preview(page) { await page.click("#to-print"); await page.waitForSelector("#print-view"); }
// window.print gets a stand-in: it counts its calls and fires afterprint, as the browser does when its print window is
// closed: at once, or with held only when the check lets it go (window.__closePrint()).
const standIn = (page, held) => page.evaluate((held) => {
  window.__prints = 0;
  window.__closePrint = () => window.dispatchEvent(new Event("afterprint"));
  window.print = () => { window.__prints++; if (!held) window.__closePrint(); };
}, !!held);
// Print in the open preview, with the stand-in: the question is there.
async function print(page) { await standIn(page); await page.click("#print-go"); await page.waitForSelector(".kit-dlg"); }
// The kit's dialog as it stands: its title, its words and its buttons.
const dlg = (page) => page.evaluate(() => { const d = document.querySelector(".kit-dlg"); return d ? { title: d.querySelector(".kit-dlg-title").textContent, body: d.querySelector(".kit-dlg-body").textContent.replace(/\s+/g, " ").trim(),
  buttons: [...d.querySelectorAll(".kit-dlg-actions .btn")].map((b) => b.textContent) } : null; });
// A press on one of the dialog's buttons, by its words. A button that records takes no press in the dialog's first 300 ms
// (a double tap on what opened it), so the check waits them out unless it says soon.
async function answer(page, label, soon) {
  if (!soon) await page.waitForTimeout(340);
  await page.locator(".kit-dlg-actions .btn").filter({ hasText: new RegExp("^" + esc(label) + "$") }).click();
}
const closed = (page) => page.waitForSelector("#print-view", { state: "detached" });
// A record that was on its way has been answered, well or badly (or the question is gone with it).
const settled = (page) => page.waitForFunction(() => !PV || !PV.ask || !PV.ask.sending);
// The tags drawn under a root: of each its layout, some of its words, how many QR codes it holds and where it lies.
const tagsIn = (page, root) => page.$$eval(root + " .lbl-tag", (tags) => tags.map((t) => {
  const r = t.getBoundingClientRect(), part = (p) => [...t.querySelectorAll(`.tbox[data-part="${p}"]`)].map((n) => n.textContent).join("");
  return { layout: t.className.replace("lbl-tag", "").trim(), serial: part("serial"), code: part("code"), price: part("price"), qr: t.querySelectorAll("svg.qr").length, x: r.left, y: r.top, w: r.width, h: r.height,
    words: [...t.querySelectorAll(".tbox")].map((n) => n.textContent).join(""), html: t.outerHTML };
}));
const serialsIn = async (page, root) => (await tagsIn(page, root)).map((t) => t.serial);
const notes = (page) => page.$$eval("#print-notes li", (ls) => ls.map((l) => l.textContent.replace(/\s+/g, " ").trim()));
// What is left of a preview: on screen, for the paper, in the page's memory.
const leftOf = (page) => page.evaluate(() => ({ view: !!document.querySelector("#print-view"), sheet: !!document.querySelector("#print-sheet"), paper: document.body.classList.contains("printing-tags"),
  asked: !!document.querySelector(".kit-dlg-wrap"), tags: document.querySelectorAll(".lbl-tag").length, held: PV !== null }));
const nothing = (l) => !l.view && !l.sheet && !l.paper && !l.asked && !l.tags && !l.held;
const open = (l) => l.view && l.sheet && l.paper && l.held;
const warned = (page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
// Every record the page sent, whether or not it reached the service.
const records = () => postedOf("record");
// What a record call holds besides the session: exactly these keys, and of each piece exactly these three.
const shape = (c) => Object.keys(c).sort().join() + " / " + [...new Set(c.pieces.map((p) => Object.keys(p).sort().join()))].join(" | ");
const SHAPE = "action,batch,layout,pieces,token / piece_id,price_uzs,tag_code";
const sent = (c) => c.pieces.map((x) => mock.pieces.find((p) => p.piece_id === x.piece_id).serial + ":" + x.tag_code + ":" + x.price_uzs).join();
const onFile = (serials) => serials.map((s) => { const p = mock.pieces.find((x) => x.serial === s); return s + ":" + p.tag_code + ":" + p.price_uzs; }).join();

// The lists the page asked for: the screen's own, and the chosen pieces read by their ids.
const screens = () => callsOf("list").filter((c) => !c.filter.pieces);
const byId = () => callsOf("list").filter((c) => c.filter.pieces);
const readsPosted = () => postedOf("list").filter((c) => c.filter.pieces).length;      // whether or not they reached the service
// A record was refused and the page is reading the batch's pieces.
async function rereading(page) { const n = readsPosted(); await answer(page, "Yes, all 3"); for (let i = 0; i < 100 && readsPosted() === n; i++) await page.waitForTimeout(20); }
const NOT_READ = "Could not read the pieces. Try again.", GONE = "No longer on file with this code.", LEFT = "These tags may not be recorded. Check the list.";
const brand = async (page, b) => { await page.selectOption("#brand", b); await still(page); };
const piece = (serial) => mock.pieces.find((p) => p.serial === serial);
const away = [];
const offFile = (serial) => { const p = piece(serial); mock.pieces.splice(mock.pieces.indexOf(p), 1); away.push(p); };      // the piece is no longer on file at all
// The batch in the question, a line a tag: the piece, its tick, whether it takes one, what is said of it.
const batchList = (page) => page.$$eval("#ask-some li", (ls) => ls.map((l) => { const i = l.querySelector("input"), g = l.querySelector(".ask-gone"); return l.querySelector(".ask-name").textContent + ":" + i.checked + (i.disabled ? ":off" : "") + (g ? ":" + g.textContent : ""); }));
const said = (page, sel) => page.$$eval(sel + " p", (ps) => ps.map((p) => p.textContent.trim()).join(" ")).catch(() => null);
const press = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);      // also what lies shut under a dialog
// Escape, a tap beside the dialog and "Back" of the preview under it, one after the other: what of the question is still
// there after each (its title), whether anything was posted, and the batch reference the page holds.
async function pushAway(page) {
  const seen = () => page.evaluate(() => { const t = document.querySelector(".kit-dlg-title"); return { title: t && t.textContent, batch: PV && PV.batch, dlgs: document.querySelectorAll(".kit-dlg").length }; });
  const was = await seen(), n = mock.posted.length, out = [];
  for (const [how, go] of [["Escape", () => page.keyboard.press("Escape")], ["a tap beside it", () => page.mouse.click(5, 5)], ["Back", () => press(page, "#print-back")]]) {
    await go().catch((e) => out.push(how + ": " + e.message.split("\n")[0]));
    await page.waitForTimeout(60);
    const now = await seen();
    if (!was.title || !was.batch || JSON.stringify(now) !== JSON.stringify(was)) out.push(how + ": " + JSON.stringify([was, now]));
  }
  if (mock.posted.length !== n) out.push("posted: " + mock.posted.slice(n).map((c) => c.action));
  if (!(await warned(page))) out.push("leaving the page asks nothing");
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- paper
// The sheets of a PDF are read by the reader the shared paper checks use (qa/lib/pdf.cjs pdfSheets): of each sheet its size
// in points, the text on it and what is filled on it.
// Chromium tells the page of a print for a PDF too (beforeprint, afterprint): with the preview open the page then asks its
// question, as after a print from the browser's own menu. A question that was not there before is answered "No" here.
async function paper(page) {
  const asked = await page.evaluate(() => !!(PV && PV.ask));
  const sheets = pdfSheets(await page.pdf({ preferCSSPageSize: true }));
  if (!asked && (await page.evaluate(() => !!(PV && PV.ask)))) { await answer(page, "No"); await page.waitForFunction(() => !PV.ask && !document.querySelector(".kit-dlg")); }
  return sheets;
}
// What the failed step of the question says: its sentences, one after the other.
const failure = (page) => page.$$eval("#record-err p", (ps) => ps.map((p) => p.textContent.trim()).join(" "));
// A sheet of the layout's size, within a point: Chromium brings a sheet to whole pixels.
const sheetOf = (s, id) => Math.abs(s.w - SIZE[id][0] * PT) <= 1 && Math.abs(s.h - SIZE[id][1] * PT) <= 1;
const a4 = (s) => Math.abs(s.w - 210 * PT) <= 1 && Math.abs(s.h - 297 * PT) <= 1;
const sizesOf = (sheets) => sheets.map((s) => Math.round(s.w * 100) / 100 + " x " + Math.round(s.h * 100) / 100);
// Where the QR lies on a sheet of the PDF itself, in mm from the sheet's top left corner (left, top, right, bottom): the box
// around everything that is filled in pure black there, text apart. The QR is all a tag fills in black, so a black shape
// anywhere outside it moves the box. What is filled in another colour, or in black inside the box, is not looked at.
// Its place (tagdraw.js): on today's tag 352 and 82 printer dots from the corner, on the sheet of a dumbbell 14 and 37 (3.5 mm
// lower than on the tag: high), and 21 squares of 4 or 3 dots each way; a dot is 0.125 mm. On the dots means on them: a
// hundredth of a millimetre is let pass, far less than a dot, so that a print step that scales the tag by a hundredth is seen on the small QR too.
const QR_AT = { tag_58x31: [44, 10.25, 54.5, 20.75], dumbbell_56x13: [1.75, 4.625, 9.625, 12.5] };
function qrOn(sheet) {
  const black = sheet.shapes.filter((b) => b.rgb.every((v) => v === 0));
  return black.length ? [Math.min(...black.map((b) => b.x0)), Math.min(...black.map((b) => b.y0)), Math.max(...black.map((b) => b.x1)), Math.max(...black.map((b) => b.y1))].map((v) => Math.round(v / PT * 10000) / 10000) : null;
}
const qrInPlace = (sheets, id) => sheets.length > 0 && sheets.every((s) => { const at = qrOn(s); return !!at && at.every((v, i) => Math.abs(v - QR_AT[id][i]) <= 0.01); });
// How the tags of the sheet end their paper, as the page is laid out for it: break-after of each, in their order.
const breaks = (page) => page.$$eval("#print-sheet .lbl-tag", (tags) => tags.map((t) => getComputedStyle(t).breakAfter).join());
// What of the page a sheet must never hold: the bar, the list, the preview's own words, a button.
const OF_THE_PAGE = /Preview|Back|Print|Choose the printer|Notes|chosen|Clear|Zz Tessa|Lock|Layout|No tag yet|NO TAG YET|In stock|Did the tags|Yes, all|Not all|Loading/;

// --------------------------------------------------------------------------------------------------------------- widths
// What is drawn under a root (the preview, or the kit's dialog), one line for whatever is wrong: no sideways scroll bar of
// the page or of a box; a control of 44 px each way (a tick box by its label) inside the window; no text under 11 px and
// none outside the window; a tag whole inside the window. The words on a tag are the tag's own and are not measured here.
const sizes = (page, root) => page.evaluate((root) => {
  const out = [], vw = window.innerWidth, vh = window.innerHeight, box = document.querySelector(root);
  if (!box) return ["no " + root];
  const drawn = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== "hidden"; };
  const name = (n) => n.localName + (n.id ? "#" + n.id : "") + (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\s+/).join(".") : "") + " \"" + (n.textContent || "").trim().slice(0, 24) + "\"";
  if (document.documentElement.scrollWidth > vw + 1) out.push("a sideways scroll bar: " + document.documentElement.scrollWidth + " of " + vw);
  const b = box.getBoundingClientRect();
  if (b.left < -0.5 || b.right > vw + 0.5 || b.top < -0.5 || b.bottom > vh + 0.5) out.push("leaves the window: " + name(box));
  for (const n of [box, ...box.querySelectorAll("*")]) {
    if (!drawn(n) || n.closest(".lbl-tag, svg")) continue;
    if (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== "visible") out.push("scrolls sideways or is cut: " + name(n));
    const r = n.getBoundingClientRect(), own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (own && parseFloat(getComputedStyle(n).fontSize) < 11) out.push("text of " + getComputedStyle(n).fontSize + ": " + name(n));
    if (own && (r.left < -0.5 || r.right > vw + 0.5)) out.push("text outside the window: " + name(n));
  }
  for (const n of box.querySelectorAll("button, select, input, a[href], summary")) {
    if (!drawn(n)) continue;
    const held = n.type === "checkbox" ? n.closest("label") : n;
    if (!held) { out.push("a tick box without a label: " + name(n)); continue; }
    const r = held.getBoundingClientRect();
    if (r.height < 43.5) out.push(Math.round(r.height * 10) / 10 + " px high: " + name(n));
    if (r.width < 43.5) out.push(Math.round(r.width * 10) / 10 + " px wide: " + name(n));
    if (r.left < -0.5 || r.right > vw + 0.5) out.push("outside the window: " + name(n));
  }
  for (const t of box.querySelectorAll(".lbl-tag")) { const r = t.getBoundingClientRect(); if (r.left < -0.5 || r.right > vw + 0.5) out.push("a tag leaves the window: " + Math.round(r.left) + ".." + Math.round(r.right) + " of " + vw); }
  return out;
}, root);
// What is read under a root in Latin letters once the data, the tags themselves and the printer's own name are taken out.
const latin = (page, root, data) => page.evaluate(([root, data]) => {
  const out = [], box = document.querySelector(root);
  if (!box) return ["no " + root];
  const take = (s, where) => { let t = String(s || ""); for (const d of data) t = t.split(d).join(" "); if (/[A-Za-z]/.test(t)) out.push(where + ": " + String(s).trim().slice(0, 80)); };
  const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && n.parentElement.getClientRects().length && !n.parentElement.closest(".lbl-tag, svg")) take(n.textContent, "text");
  for (const n of [box, ...box.querySelectorAll("*")]) for (const a of ["aria-label", "title", "placeholder", "alt"]) if (n.hasAttribute(a)) take(n.getAttribute(a), a);
  return out;
}, [root, data]);
const DATA = () => [...new Set(mock.pieces.concat(away).flatMap((p) => [p.brand, p.article, p.serial, p.name_ru, p.size, p.barcode]).concat(["Godex tags 58x31", "Godex dumbbell 56x13", "bronze", "Wi-Fi"]).filter(Boolean))].sort((a, b) => b.length - a.length);

module.exports = async (run, browser) => {
  // "Preview and print" opens the chosen tags over the page, drawn as they print and enlarged; Escape and Back close it.
  await run("preview", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await tick(page, 3);
    await preview(page);
    const view = await page.evaluate(() => { const v = document.querySelector("#print-view"), r = v.getBoundingClientRect(), t = document.getElementById(v.getAttribute("aria-labelledby"));
      return { role: v.getAttribute("role"), modal: v.getAttribute("aria-modal"), title: t && t.textContent, parent: v.parentElement.localName, box: [r.left, r.top, r.width, r.height].map(Math.round).join(),
        shut: document.querySelector("#app").inert, focus: document.activeElement.id }; });
    check("preview: \"Preview and print\" opens the tags over the whole page, as a dialog named \"Preview\"", view.role === "dialog" && view.modal === "true" && view.title === "Preview" && view.parent === "body" && view.box === "0,0,1280,800", view);
    check("preview: the page behind it is shut and the keyboard stands on Print", view.shut === true && view.focus === "print-go", view);
    let tags = await tagsIn(page, "#print-view");
    check("preview: one tag for each chosen piece, in the list's order", tags.map((t) => t.serial).join() === "ZZ.LBL.0001,ZZ.LBL.0002,ZZ.LBL.0003" && tags.map((t) => t.code).join() === [1, 2, 3].map((n) => mock.tagCode(9000000000 + n)).join(), tags.map((t) => [t.serial, t.code]));
    check("preview: in the chosen layout, each with its QR and its price", tags.every((t) => t.layout === "tag_58x31" && t.qr === 1) && tags.map((t) => t.price).join() === "115 171 875,20 500 000,20 750 000", tags.map((t) => [t.layout, t.qr, t.price]));
    check("preview: it says how many tags and in which layout", (await words(page, "#print-count")) === "3 tags · Tag 58 × 31 mm", await words(page, "#print-count"));
    check("preview: and which printer to choose, and where printing is done", (await words(page, "#print-printer")) === PRINTER("Godex tags 58x31"), await words(page, "#print-printer"));
    const k = tags.map((t) => [t.w / (58 * MM), t.h / (31 * MM)]);
    check("preview: a tag is enlarged on screen, by the same measure each way", k.every(([a, b]) => a >= 2 && a <= 4 && Math.abs(a - b) < 0.005) && new Set(k.map(([a]) => a.toFixed(3))).size === 1, k);
    const apart = tags.every((a, i) => tags.every((b, j) => i === j || a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5));
    check("preview: no tag lies over another, none leaves the window sideways, and the page has no sideways scroll bar", apart && tags.every((t) => t.x >= 0 && t.x + t.w <= 1280) && (await noHScroll(page)), tags.map((t) => [t.x, t.y, t.w, t.h].map(Math.round)));
    const lines = await page.$$eval("#print-view .pv-paper", (ps) => ps.map((p) => { const o = p.querySelector(".pv-outline path"), t = p.querySelector(".lbl-tag"); if (!o || !t) return null; const a = o.getBoundingClientRect(), b = t.getBoundingClientRect();
      return { off: Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.right - b.right), Math.abs(a.bottom - b.bottom)), stroke: getComputedStyle(o).stroke, fill: getComputedStyle(o).fill }; }));
    check("preview: each tag lies on white inside a line that shows where the paper ends", lines.length === 3 && lines.every((l) => l && l.off <= 1.5 && l.fill === "rgb(255, 255, 255)" && l.stroke !== "none" && l.stroke !== "rgb(255, 255, 255)"), lines);
    check("preview: no notes, when no tag has any", !(await page.$("#print-notes")));
    const sheet = await page.evaluate(() => { const s = document.querySelector("#print-sheet"); return s && { parent: s.parentElement.localName, kids: [...s.children].map((c) => c.className).join(), seen: s.getClientRects().length, cls: document.body.classList.contains("printing-tags") }; });
    check("preview: the same tags wait at their true size in #print-sheet, a child of body that the screen does not show", !!sheet && sheet.parent === "body" && sheet.kids === Array(3).fill("lbl-tag tag_58x31").join() && sheet.seen === 0 && sheet.cls === true, sheet);
    const onPaper = await tagsIn(page, "#print-sheet");
    check("preview: what waits for the paper is what the preview shows, sign for sign", onPaper.length === 3 && onPaper.every((t, i) => t.html === tags[i].html), onPaper.map((t, i) => t.html === tags[i].html));
    await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
    check("preview: Tab stays inside it", await page.evaluate(() => !!document.activeElement.closest("#print-view")));
    await page.keyboard.press("Escape");
    await closed(page);
    check("preview: Escape closes it, and nothing of it is left", nothing(await leftOf(page)), await leftOf(page));
    check("preview: the ticks are kept, and the keyboard is back on \"Preview and print\"", (await picked(page)).join() === "ZZ.LBL.0001,ZZ.LBL.0002,ZZ.LBL.0003" && (await words(page, "#chosen-count")) === "3 chosen"
      && (await page.evaluate(() => document.activeElement.id === "to-print" && !document.querySelector("#app").inert)), [await picked(page), await page.evaluate(() => document.activeElement.id)]);
    await preview(page);
    check("preview: it opens again as before", open(await leftOf(page)) && (await serialsIn(page, "#print-view")).join() === "ZZ.LBL.0001,ZZ.LBL.0002,ZZ.LBL.0003");
    await page.click("#print-back");
    await closed(page);
    check("preview: \"Back\" closes it and keeps the ticks", nothing(await leftOf(page)) && (await picked(page)).length === 3 && (await words(page, "#print-back")) === null, [await leftOf(page), await picked(page)]);
    check("preview: looking at tags records nothing", records().length === 0, records());

    // the other layout
    await layout(page, "dumbbell_56x13");
    await tick(page, ["ZZ.LBL.0006"]);
    await preview(page);
    tags = await tagsIn(page, "#print-view");
    check("preview: the dumbbell layout: four tags in the list's order, with the price in millions", tags.map((t) => t.serial).join() === "ZZ.LBL.0001,ZZ.LBL.0002,ZZ.LBL.0003,ZZ.LBL.0006" && tags.every((t) => t.layout === "dumbbell_56x13" && t.qr === 1)
      && tags[0].price === "115,17 млн сум" && tags[3].price === "1 250,00 млн сум", tags.map((t) => [t.serial, t.layout, t.price]));
    check("preview: it names the dumbbell's layout and its printer", (await words(page, "#print-count")) === "4 tags · Dumbbell 56 × 13 mm" && (await words(page, "#print-printer")) === PRINTER("Godex dumbbell 56x13"), [await words(page, "#print-count"), await words(page, "#print-printer")]);
    const kd = tags.map((t) => [t.w / (56 * MM), t.h / (13 * MM)]);
    check("preview: the dumbbell is enlarged too", kd.every(([a, b]) => a >= 2 && a <= 4 && Math.abs(a - b) < 0.005), kd);
    // its outline: two ends whose full height ends at 16.2 mm, and the neck from 21 mm on, 5.8 mm high. The printer sets this
    // tag 3.5 mm above its place on the sheet, so the sheet's top lies that much over the line, enlarged as the tag is
    const shape = await page.$$eval("#print-view .pv-paper .pv-outline", (os) => os.map((o) => { const s = o.querySelector("svg"), p = o.querySelector("path"), at = (x, y) => p.isPointInFill(new DOMPoint(x, y)), r = p.getBoundingClientRect(), t = o.parentElement.querySelector(".lbl-tag").getBoundingClientRect(), up = 3.5 / 13 * t.height;
      return { box: s.getAttribute("viewBox"), ends: at(1, 1) && at(16.1, 0.1) && at(16.1, 12.9) && at(39.9, 0.1) && at(39.9, 12.9) && at(55, 12), neck: at(28, 6.5) && at(21.1, 3.7) && at(34.9, 9.3), cut: !at(28, 3.5) && !at(20.8, 3) && !at(18.6, 1.5) && !at(37.4, 11.5) && !at(28, 9.5),
        off: Math.max(Math.abs(r.left - t.left), Math.abs(r.top - t.top - up), Math.abs(r.right - t.right), Math.abs(r.bottom - t.bottom - up)), stroke: getComputedStyle(p).stroke }; }));
    check("preview: the dumbbell is shown with its outline, two ends and the neck between them, and lies in it as the printer will set it", shape.length === 4 && shape.every((s) => s.box === "0 0 56 13" && s.ends && s.neck && s.cut && s.off <= 1.5 && s.stroke !== "none"), shape);
    const bare = await page.evaluate(() => ({ kids: [...document.querySelector("#print-sheet").children].map((c) => c.className).join(), lines: document.querySelectorAll("#print-sheet .pv-outline, #print-sheet svg:not(.qr)").length }));
    check("preview: the outline is not among what waits for the paper", bare.kids === Array(4).fill("lbl-tag dumbbell_56x13").join() && bare.lines === 0, bare);
    await page.keyboard.press("Escape"); await closed(page);
    check("preview: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // What a tag could not say is listed above the tags, each with its serial, in the page's language.
  await run("notes", async () => {
    const LONG = "ZZ-" + "MW".repeat(30);
    const NOTES = ["No word for the material \"{m}\".", "No price on file.", "Too long for the tag, cut short: \"{t}\".", "Not a valid tag code, left out."];
    for (const lang of ["en", "ru"]) {
      mock.reset();
      mock.mk({ arrived: "2026-12-24", article: "ZZ-A-0000", serial: LONG });
      const { ctx, page, errors } = await setup(browser, wide, { keep: true, lang });
      await layout(page, "dumbbell_56x13");
      await tick(page, [LONG, "ZZ.LBL.0001", "ZZ.LBL.0005", "ZZ.LBL.0010"]);
      await preview(page);
      const got = await notes(page);
      const drawn = await page.evaluate(() => chosenList().flatMap((p) => tagNode(p, S.layout).notes.map((n) => p.serial + " " + tr(n.text, n.vars))));
      check(`notes: ${lang}: what the drawing notes of each tag is listed with the tag's serial`, got.length >= 3 && got.join("\n") === drawn.join("\n"), [got, drawn]);
      const cut = lang === "ru" ? /^ZZ-(MW)+ Не помещается на бирке, сокращено: «.+»\.$/ : /^ZZ-(MW)+ Too long for the tag, cut short: ".+"\.$/;
      check(`notes: ${lang}: no price, a material without a word and a line cut short, in the page's language`, got.includes(lang === "ru" ? "ZZ.LBL.0005 Цена не указана." : "ZZ.LBL.0005 No price on file.")
        && got.includes(lang === "ru" ? "ZZ.LBL.0010 Нет слова для материала «bronze»." : "ZZ.LBL.0010 No word for the material \"bronze\".") && got.some((n) => cut.test(n)) && !got.some((n) => /^ZZ\.LBL\.0001 /.test(n)), got);
      const above = await page.evaluate(() => { const n = document.querySelector("#print-notes").getBoundingClientRect(), t = document.querySelector("#print-view .pv-paper").getBoundingClientRect(); return n.height > 0 && n.bottom <= t.top; });
      check(`notes: ${lang}: they stand above the tags`, above);
      check(`notes: ${lang}: a tag with a note is drawn all the same`, (await serialsIn(page, "#print-view")).length === 4 && (await words(page, "#print-count")) === (lang === "ru" ? "4 бирки · Гантель 56 × 13 мм" : "4 tags · Dumbbell 56 × 13 mm"), await words(page, "#print-count"));
      if (lang === "ru") {
        check("notes: ru: each sentence of a note has its Russian", (await page.evaluate((list) => list.filter((s) => !Object.prototype.hasOwnProperty.call(RU, s) || !/[а-яё]/i.test(RU[s])), NOTES)).length === 0);
        check("notes: ru: the preview in Russian", (await words(page, "#print-title")) === "Просмотр" && (await words(page, "#print-back")) === "Назад" && (await words(page, "#print-go")) === "Печать"
          && (await words(page, "#print-printer")) === "В окне печати выберите принтер «Godex dumbbell 56x13». Печать выполняется на компьютере с принтером бирок.", [await words(page, "#print-title"), await words(page, "#print-printer")]);
        // a note that a line was cut short quotes what is left of it: data too
        const quoted = await page.evaluate(() => chosenList().flatMap((p) => tagNode(p, S.layout).notes.flatMap((n) => Object.values(n.vars || {}).map(String))));
        const en = await latin(page, "#print-view", DATA().concat(quoted).sort((a, b) => b.length - a.length));
        check("notes: ru: nothing of the preview is left in English", en.length === 0, en);
      }
      check(`notes: ${lang}: no script errors`, errors.length === 0, errors);
      await ctx.close();
    }
    // what comes from the data is text, in a note too
    mock.reset();
    const BRAND = '<img src=x onerror="window.__x=1">', SERIAL = "<b>ZZ</b>&amp;<img src=x onerror=window.__x=2>";
    mock.mk({ brand: BRAND, arrived: "2026-12-26", serial: SERIAL, article: "<i>ZZ</i>", price_uzs: null, name_ru: '<script>window.__x=3</script>' });
    const { ctx, page, errors, foreign } = await setup(browser, wide, { keep: true });
    await tick(page, 2);
    await preview(page);
    check("notes: a serial of <b>…</b> is named as text", (await notes(page)).join() === SERIAL + " No price on file.", await notes(page));
    await print(page);
    await answer(page, "Not all");
    await page.waitForSelector("#ask-some");
    check("notes: and so it is in the list of the batch", (await words(page, "#ask-some li")).includes(SERIAL), await words(page, "#ask-some li"));
    const made = await page.evaluate(() => ({ x: window.__x, made: document.querySelectorAll("#print-view :is(img, b, i, script), #print-sheet :is(img, b, i, script), .kit-dlg :is(img, b, i, script)").length }));
    check("notes: nothing of the data became markup, nothing ran, nothing was asked of another site", JSON.stringify(made) === '{"made":0}' && foreign.length === 0, [made, foreign]);
    check("notes: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
  });

  // The list is read again before the tags are drawn: what changed since a piece was ticked is on the tag.
  await run("stale", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide);
    await tick(page, 2);
    mock.pieces[0].price_uzs = 99000000;                               // re-priced since it was ticked
    const before = [callsOf("start").length, screens().length];
    await preview(page);
    const tags = await tagsIn(page, "#print-view");
    check("stale: the page reads the start and the list again before it draws", callsOf("start").length === before[0] + 1 && screens().length === before[1] + 1, [before, callsOf("start").length, screens().length]);
    check("stale: and the chosen pieces by their ids, those and no others", byId().length === 1 && JSON.stringify(byId()[0].filter) === JSON.stringify({ pieces: ["ZZ.LBL.0001", "ZZ.LBL.0002"].map(idOf) }), byId().map((c) => c.filter));
    check("stale: a piece re-priced since it was ticked is drawn with today's price", tags.map((t) => t.price).join() === "99 000 000,20 500 000", tags.map((t) => t.price));
    await print(page);
    await answer(page, "Yes, all 2");
    await closed(page);
    check("stale: and that price is the one recorded", records().length === 1 && sent(records()[0]) === "ZZ.LBL.0001:" + mock.tagCode(9000000001) + ":99000000,ZZ.LBL.0002:" + mock.tagCode(9000000002) + ":20500000", records().map(sent));
    await still(page);

    // the screen's list fails and the chosen pieces come: they are what is drawn
    await tick(page, 2);
    net.list = ["refused"];
    await preview(page);
    check("stale: a list that did not come does not stop a preview whose pieces did", (await serialsIn(page, "#print-view")).length === 2);
    await page.keyboard.press("Escape"); await closed(page);
    check("stale: the list then says why it is not there, and what was ticked stays chosen", (await words(page, "#list-err p")) === "Could not load the list." && (await words(page, "#chosen-count")) === "2 chosen", [await words(page, "#list-err"), await words(page, "#chosen-count")]);
    await page.click("#list-err .btn"); await still(page);
    // the counts fail and the list comes: the tags are drawn from the list
    net.start = ["refused"];
    await preview(page);
    check("stale: counts that did not come do not stop a preview either", (await serialsIn(page, "#print-view")).length === 2, await leftOf(page));
    await page.keyboard.press("Escape"); await closed(page);

    // a chosen piece that the filter no longer shows and that is still in store
    mock.print(mock.pieces.find((p) => p.serial === "ZZ.LBL.0003"), { printed_at: new Date().toISOString() });      // somebody else printed its tag
    await preview(page);
    check("stale: a chosen piece that the list no longer shows is drawn all the same", (await serialsIn(page, "#print-view")).join() === "ZZ.LBL.0003,ZZ.LBL.0005" && !(await picked(page)).includes("ZZ.LBL.0003"), [await serialsIn(page, "#print-view"), await picked(page)]);
    await page.keyboard.press("Escape"); await closed(page);

    // the session ends while the pieces are read again
    mock.expire();
    await page.click("#to-print");
    await handedOver(page);
    check("stale: a session that ended locks the page instead of a preview", (await gates(page)).join() === "labels" && nothing(await leftOf(page)) && (await page.evaluate(() => S.chosen.size === 0 && document.querySelector("#app").children.length === 0)), await leftOf(page));
    check("stale: no script errors", errors.every((e) => /500|401/.test(e)), errors);
    await ctx.close();
    mock.reset();
  });

  // The chosen pieces are read by their ids, so a tag is right whatever the filter shows.
  await run("other filter", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, wide, { lang });
      await tick(page, ["ZZ.LBL.0001", "ZZ.LBL.0002"]);
      await brand(page, "Zz Other");
      piece("ZZ.LBL.0001").price_uzs = 99000000;                         // re-priced on file while another brand is shown
      await preview(page);
      check(`other filter: ${lang}: a piece re-priced on file is drawn with today's price`, (await tagsIn(page, "#print-view")).map((t) => t.price).join() === "99 000 000,20 500 000" && (await tagsIn(page, "#print-sheet")).map((t) => t.price).join() === "99 000 000,20 500 000", (await tagsIn(page, "#print-view")).map((t) => t.price));
      check(`other filter: ${lang}: the old price is nowhere, on screen or in the page's memory`, await page.evaluate(() => !/115\s?171\s?875/.test(document.querySelector("#print-view").textContent + document.querySelector("#print-sheet").textContent + JSON.stringify([...S.chosen.values()]) + JSON.stringify(PV.tags))));
      await print(page);
      await answer(page, lang === "ru" ? "Да, все 2" : "Yes, all 2");
      await closed(page);
      check(`other filter: ${lang}: and today's price is the one recorded`, records().length === 1 && records()[0].pieces.map((p) => p.price_uzs).join() === "99000000,20500000" && mock.prints.filter((r) => r.batch_id === records()[0].batch).map((r) => r.price_uzs).join() === "99000000,20500000", records().map(sent));
      await still(page);
      check(`other filter: ${lang}: nothing stays chosen, no script errors`, (await page.evaluate(() => S.chosen.size)) === 0 && errors.length === 0, errors);

      // pieces that left the store before the preview: one outside the filter, one inside it
      await tick(page, ["ZZ.LBL.0028"]);
      await brand(page, "");
      await tick(page, ["ZZ.LBL.0003", "ZZ.LBL.0005"]);
      await brand(page, "Zz Other");
      piece("ZZ.LBL.0003").state = "sold"; piece("ZZ.LBL.0028").state = "sold";
      await preview(page);
      const NOTE = lang === "ru" ? "Изделия больше нет в магазине, бирка пропущена." : "No longer in store, left out.";
      check(`left the store: ${lang}: a note above the tags names each by its serial`, (await notes(page)).slice(0, 1).join() === "ZZ.LBL.0003 " + NOTE && (await notes(page)).includes("ZZ.LBL.0028 " + NOTE), await notes(page));
      check(`left the store: ${lang}: it is left out of the preview and of the paper, and the count is of the tags drawn`, (await serialsIn(page, "#print-view")).join() === "ZZ.LBL.0005" && (await serialsIn(page, "#print-sheet")).join() === "ZZ.LBL.0005" && /^1 (tag|бирка) /.test(await words(page, "#print-count")), [await serialsIn(page, "#print-view"), await words(page, "#print-count")]);
      check(`left the store: ${lang}: its tick is gone`, (await chosen(page)).join() === "ZZ.LBL.0005" && (await words(page, "#chosen-count")) === (lang === "ru" ? "Выбрано: 1" : "1 chosen"), [await chosen(page), await words(page, "#chosen-count")]);
      check(`left the store: ${lang}: the counts are read again`, (await words(page, "#which")).endsWith(" 29"), await words(page, "#which"));
      await print(page);
      await answer(page, lang === "ru" ? "Да" : "Yes");
      await closed(page);
      check(`left the store: ${lang}: and it is not in the record`, records().length === 2 && sent(records()[1]) === "ZZ.LBL.0005:" + piece("ZZ.LBL.0005").tag_code + ":null", records().map(sent));
      await still(page);

      // all of them gone
      await brand(page, "");
      await tick(page, ["ZZ.LBL.0006", "ZZ.LBL.0007"]);
      piece("ZZ.LBL.0006").state = "sold"; piece("ZZ.LBL.0007").state = "sold";
      await preview(page);
      check(`left the store: ${lang}: with all of them gone the preview shows the notes, no tag, and no Print`, (await notes(page)).join() === ["ZZ.LBL.0006 ", "ZZ.LBL.0007 "].map((x) => x + NOTE).join() && (await page.evaluate(() => document.querySelectorAll(".lbl-tag").length === 0 && document.querySelector("#print-go").disabled && document.activeElement.id === "print-back" && S.chosen.size === 0)), await notes(page));
      if (lang === "ru") check("left the store: ru: nothing is left in English", (await latin(page, "#print-view", DATA())).length === 0, await latin(page, "#print-view", DATA()));
      await page.click("#print-back"); await closed(page);
      check(`left the store: ${lang}: closed, nothing is chosen and the keyboard is on the list`, (await page.evaluate(() => S.chosen.size === 0 && ["pick-all", "q"].includes(document.activeElement.id))) && errors.length === 0, [await page.evaluate(() => document.activeElement.id), errors]);
      await ctx.close();
      mock.reset();
    }
  });

  // While the page reads, its button says so; a reading that fails opens nothing and is told.
  await run("reading", async () => {
    for (const lang of ["en", "ru"]) for (const w of [1280, 360]) {
      const { ctx, page, errors, net } = await setup(browser, { width: w, height: 800 }, { lang });
      const button = () => page.evaluate(() => { const b = document.querySelector("#to-print"); return { said: b.innerText.trim(), busy: b.getAttribute("aria-busy"), off: b.getAttribute("aria-disabled"), dead: b.disabled, name: b.getAttribute("aria-label"), held: document.activeElement === b }; });
      const LOADING = lang === "ru" ? "Загружаем…" : "Loading…", NAME = lang === "ru" ? "Просмотр и печать" : "Preview and print", REST = w === 360 ? (lang === "ru" ? "Просмотр" : "Preview") : NAME;
      await tick(page, 2);
      net.pieces = [900]; net.list = [300]; net.start = [300];
      const asked = [callsOf("start").length, screens().length, byId().length];
      await page.click("#to-print");
      await page.waitForTimeout(100);
      const b1 = await button();
      check(`reading: ${lang} ${w} px: the button shows that the page is busy, in words and for a screen reader, and keeps the keyboard`, b1.said === LOADING && b1.busy === "true" && b1.off === "true" && !b1.dead && b1.held && b1.name.startsWith(NAME) && b1.name.includes(LOADING), b1);
      const bar = await page.evaluate(() => { const k = [...document.querySelectorAll("#chosen-count, #chosen-clear, #to-print")].map((n) => n.getBoundingClientRect()); return { row: k.every((r) => r.top < Math.min(...k.map((x) => x.bottom))), in: k.every((r) => r.left >= 0 && r.right <= window.innerWidth + 0.5), wide: document.documentElement.scrollWidth <= window.innerWidth + 1 }; });
      check(`reading: ${lang} ${w} px: the line at the bottom stays one row inside the window`, bar.row && bar.in && bar.wide, bar);
      await shot(page, `p-${lang}-${w}-reading`);
      await page.waitForTimeout(450);                                  // the counts and the list have come by now, the pieces have not
      const b2 = await button();
      const free = await page.$$eval("#pieces .pick input", (is) => is.filter((i) => !i.disabled).length);
      check(`reading: ${lang} ${w} px: it is busy until the pieces themselves are there, and no other piece can be ticked meanwhile`, b2.said === LOADING && b2.busy === "true" && free === 0 && !(await page.$("#print-view")), [b2, free]);
      await page.evaluate(() => { document.querySelector("#to-print").click(); openPreview(); });
      await page.waitForSelector("#print-view");
      check(`reading: ${lang} ${w} px: a second press while it reads asks nothing more and opens one preview`, callsOf("start").length === asked[0] + 1 && screens().length === asked[1] + 1 && byId().length === asked[2] + 1
        && (await page.evaluate(() => document.querySelectorAll("#print-view").length + "/" + document.querySelectorAll("#print-sheet").length)) === "1/1", [asked, callsOf("start").length, screens().length, byId().length]);
      await page.evaluate(() => openPreview());
      await page.waitForTimeout(100);
      check(`reading: ${lang} ${w} px: and with the preview open another is not opened`, byId().length === asked[2] + 1 && (await page.evaluate(() => document.querySelectorAll("#print-view").length)) === 1);
      await page.keyboard.press("Escape"); await closed(page);
      const b3 = await button();
      check(`reading: ${lang} ${w} px: afterwards the button is as before`, b3.said === REST && b3.busy === null && b3.off === null && b3.name === NAME && b3.held, b3);

      // the reading fails: an error of the server, no connection, an answer that is not the service's
      for (const [name, how] of [["an error of the server", "refused"], ["no connection", "abort"], ["a foreign answer", { foreign: "<html>Wi-Fi</html>" }]]) {
        net.pieces = [how];
        await page.click("#to-print");
        await page.waitForSelector(".kit-dlg");
        const d = await dlg(page);
        check(`reading: ${lang} ${w} px: ${name}: no preview opens and the page says so`, d.body === (lang === "ru" ? "Не удалось прочитать данные изделий. Попробуйте ещё раз." : NOT_READ) && !(await page.$("#print-view")) && !(await page.$("#print-sheet")), d);
        if (how === "refused") { const bad = await sizes(page, ".kit-dlg"); check(`reading: ${lang} ${w} px: the word of it: sizes`, bad.length === 0, bad); await shot(page, `p-${lang}-${w}-not-read`); }
        if (lang === "ru") check(`reading: ru ${w} px: ${name}: nothing is left in English`, (await latin(page, ".kit-dlg", DATA())).length === 0, await latin(page, ".kit-dlg", DATA()));
        await page.keyboard.press("Escape");
        await page.waitForSelector(".kit-dlg", { state: "detached" });
        check(`reading: ${lang} ${w} px: ${name}: the ticks are kept and the button is free again`, (await page.evaluate(() => S.chosen.size)) === 2 && (await picked(page)).length === 2 && (await button()).busy === null && (await button()).held, await button());
      }
      net.pieces = [];
      await preview(page);
      check(`reading: ${lang} ${w} px: pressed again it opens, no script errors`, (await serialsIn(page, "#print-view")).length === 2 && errors.every((e) => /500/.test(e)), errors);
      await ctx.close();
      mock.reset();
    }
    // a lock while it reads
    const { ctx, page, net } = await setup(browser, wide);
    await tick(page, 2);
    net.pieces = ["401"];
    await page.click("#to-print");
    await handedOver(page);
    check("reading: a session that ends at the reading by ids locks the page, with nothing left", nothing(await leftOf(page)) && (await page.evaluate(() => S.chosen.size === 0 && !pvReading)), await leftOf(page));
    await ctx.close();
    mock.reset();
  });

  // A code that fails its check digit is never drawn: its piece is left out of the preview, of the paper and of the record.
  await run("bad code", async () => {
    mock.reset();
    const BAD = mock.tagCode(9000000777).slice(0, 11) + (Number(mock.tagCode(9000000777)[11]) + 1) % 10;
    mock.mk({ arrived: "2026-12-24", article: "ZZ-A-0000", serial: "ZZ.LBL.BAD", tag_code: BAD });
    const { ctx, page, errors } = await setup(browser, wide, { keep: true });
    check("bad code: (the stand-in hands out a piece whose code fails its check digit)", (await rowsOf(page))[0].serial === "ZZ.LBL.BAD" && (await page.evaluate((c) => !tagCodeOk(c) && /^2[0-9]{11}$/.test(c), BAD)));
    await tick(page, 3);
    await preview(page);
    const tags = await tagsIn(page, "#print-view");
    check("bad code: the piece is left out of the preview and of what waits for the paper", tags.map((t) => t.serial).join() === "ZZ.LBL.0001,ZZ.LBL.0002" && (await serialsIn(page, "#print-sheet")).join() === "ZZ.LBL.0001,ZZ.LBL.0002"
      && (await page.evaluate((c) => !document.body.textContent.includes(c) || ![...document.querySelectorAll(".lbl-tag")].some((t) => t.textContent.includes(c)), BAD)), tags.map((t) => t.serial));
    check("bad code: a note above the tags names it by its serial", (await notes(page)).join() === "ZZ.LBL.BAD Not a valid tag code, left out.", await notes(page));
    check("bad code: the count is of the tags drawn", (await words(page, "#print-count")) === "2 tags · Tag 58 × 31 mm", await words(page, "#print-count"));
    const sheets = await paper(page);
    check("bad code: two sheets of paper", sheets.length === 2 && sheets.every((s) => sheetOf(s, "tag_58x31")) && !sheets.some((s) => flat(s.text).includes("ZZ.LBL.BAD")), sizesOf(sheets));
    await print(page);
    check("bad code: the question counts the tags drawn", (await dlg(page)).buttons.join() === "No,Not all,Yes, all 2", await dlg(page));
    await answer(page, "Yes, all 2");
    await closed(page);
    check("bad code: the record holds the two, not the piece left out", records().length === 1 && sent(records()[0]) === onFile(["ZZ.LBL.0001", "ZZ.LBL.0002"]) && !mock.prints.some((r) => r.tag_code === BAD), records().map(sent));
    await still(page);
    check("bad code: the piece stays ticked", (await chosen(page)).join() === "ZZ.LBL.BAD" && (await picked(page)).join() === "ZZ.LBL.BAD" && (await toastText(page)) === "2 tags recorded.", [await chosen(page), await toastText(page)]);

    // nothing but the bad one is chosen
    await preview(page);
    const none = await page.evaluate(() => ({ tags: document.querySelectorAll(".lbl-tag").length, qr: document.querySelectorAll("#print-view svg.qr, #print-sheet svg.qr").length, go: document.querySelector("#print-go").disabled, focus: document.activeElement.id }));
    check("bad code: when no chosen piece can be drawn the preview shows the note, no tag and no QR", none.tags === 0 && none.qr === 0 && (await notes(page)).join() === "ZZ.LBL.BAD Not a valid tag code, left out.", [none, await notes(page)]);
    check("bad code: and Print is not available", none.go === true && none.focus === "print-back", none);
    await standIn(page);
    await page.evaluate(() => { document.querySelector("#print-go").click(); printNow(); window.__closePrint(); });
    await page.waitForTimeout(100);
    check("bad code: nothing goes to the printer and nothing is asked", (await page.evaluate(() => window.__prints)) === 0 && !(await page.$(".kit-dlg")) && records().length === 1);
    const ru = await page.evaluate(() => { const was = LANG; LANG = "ru"; const s = tr("Not a valid tag code, left out."); LANG = was; return s; });
    check("bad code: the note in Russian", ru === "Код бирки неверный, бирка пропущена.", ru);
    await page.click("#print-back"); await closed(page);
    check("bad code: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
  });

  // A record takes 500 pieces, and a refusal would come after the tags are on paper: more than 500 chosen open no preview.
  await run("over 500", async () => {
    mock.reset(); mock.upTo(612);
    const { ctx, page, errors } = await setup(browser, wide, { keep: true });
    await page.click("#pieces thead .c-pick label");                   // the 500 shown
    await which(page, "all");
    await page.selectOption("#brand", "Zz Other"); await still(page);
    await page.click("#pieces thead .c-pick label");                   // and five of another brand
    const before = [callsOf("start").length, callsOf("list").length];
    await page.click("#to-print");
    await page.waitForSelector(".kit-dlg");
    const d = await dlg(page);
    check("over 500: with 505 chosen the kit's dialog says that a print takes up to 500", d.body === "A print takes up to 500 tags. 505 are chosen." && d.buttons.join() === "Close", d);
    check("over 500: no preview opens and nothing is read", byId().length === 0 && !(await page.$("#print-view")) && !(await page.$("#print-sheet")) && callsOf("start").length === before[0] && callsOf("list").length === before[1], await leftOf(page));
    const ru = await page.evaluate(() => { const was = LANG; LANG = "ru"; const s = tr("A print takes up to 500 tags. {n} are chosen.", { n: 505 }); LANG = was; return s; });
    check("over 500: the sentence in Russian", ru === "За один раз печатается до 500 бирок. Выбрано: 505.", ru);
    await answer(page, "Close", true);
    await page.waitForSelector(".kit-dlg", { state: "detached" });
    check("over 500: closed, everything is still chosen", nothing(await leftOf(page)) && (await words(page, "#chosen-count")) === "505 chosen", [await leftOf(page), await words(page, "#chosen-count")]);
    await page.click("#pieces thead .c-pick label");                   // the five off again
    check("over 500: (500 are chosen now)", (await words(page, "#chosen-count")) === "500 chosen");
    await page.click("#to-print");
    await page.waitForSelector("#print-view", { timeout: 30000 });
    check("over 500: 500 chosen open the preview, with 500 tags", (await page.evaluate(() => document.querySelectorAll("#print-view .lbl-tag").length + "/" + document.querySelectorAll("#print-sheet .lbl-tag").length)) === "500/500"
      && (await words(page, "#print-count")) === "500 tags · Tag 58 × 31 mm", await words(page, "#print-count"));
    await print(page);
    await answer(page, "Yes, all 500");
    await closed(page);
    check("over 500: and the 500 are recorded in one batch", records().length === 1 && records()[0].pieces.length === 500 && mock.prints.filter((r) => r.batch_id === records()[0].batch).length === 500 && (await toastText(page)) === "500 tags recorded.", [records().length, await toastText(page)]);
    check("over 500: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
  });

  // On paper: with the preview open nothing but the tags, one a sheet, each sheet the tag's own size; without it the list on A4.
  await run("tag paper", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await which(page, "all");
    await tick(page, 3);
    let sheets = await paper(page);
    const listed = sheets.map((s) => s.text).join(" "), list = flat(listed);
    check("paper: before a preview the PDF is A4", sheets.length >= 1 && sheets.every(a4), sizesOf(sheets));
    check("paper: and holds the list", ["Tags", "31pieces", "ZZ.LBL.0001", "ZZ-A-0002", "115171875", "ZZ.LBL.O-3"].every((w) => list.includes(w)) && !/Артикул|Цена|DELARDI/.test(list), list.slice(0, 300));
    await preview(page);
    sheets = await paper(page);
    const drawn = await tagsIn(page, "#print-sheet");
    check("paper: with the preview open the PDF has as many sheets as tags", sheets.length === 3, sizesOf(sheets));
    check("paper: each sheet is 58 x 31 mm (164.41 x 87.87 pt, within a point)", sheets.length > 0 && sheets.every((s) => sheetOf(s, "tag_58x31")), sizesOf(sheets));
    check("paper: each sheet holds its tag, in the list's order", sheets.length === 3 && sheets.every((s, i) => flat(s.text).includes(drawn[i].serial) && flat(s.text).includes(drawn[i].code) && !sheets.some((o, j) => j !== i && flat(o.text).includes(drawn[i].code))), sheets.map((s) => flat(s.text).slice(0, 80)));
    check("paper: and nothing else: its text is the tag's own words, sign for sign", sheets.length === 3 && sheets.every((s, i) => flat(s.text) === flat(drawn[i].words)), sheets.map((s, i) => [flat(s.text), flat(drawn[i].words)]));
    check("paper: no word of the bar, the list, the preview or a button", !sheets.some((s) => OF_THE_PAGE.test(s.text)) && OF_THE_PAGE.test(listed) && OF_THE_PAGE.test(await page.evaluate(() => document.querySelector("#print-view").innerText)), sheets.map((s) => (OF_THE_PAGE.exec(s.text) || [""])[0]));
    check("paper: in the PDF itself the box around all that is filled in pure black, the QR, lies 44 to 54.5 mm across and 10.25 to 20.75 mm down on every sheet, its edges on the printer's dots", sheets.length === 3 && qrInPlace(sheets, "tag_58x31"), sheets.map(qrOn));
    // the same, as the page is laid out for paper
    await page.emulateMedia({ media: "print" });
    const laid = await page.evaluate(() => ({ other: [...document.body.querySelectorAll("*")].filter((n) => n.getClientRects().length && !n.closest("#print-sheet")).map((n) => n.localName + (n.id ? "#" + n.id : "")).slice(0, 6),
      tags: [...document.querySelectorAll("#print-sheet .lbl-tag")].map((t) => { const r = t.getBoundingClientRect(); return [r.width, r.height]; }), view: document.querySelectorAll("#print-view .lbl-tag").length }));
    check("paper: laid out for paper, nothing but #print-sheet is drawn", laid.other.length === 0 && laid.view === 3, laid.other);
    check("paper: and each tag has its true size", laid.tags.length === 3 && laid.tags.every(([w, h]) => Math.abs(w - 58 * MM) < 0.1 && Math.abs(h - 31 * MM) < 0.1), laid.tags);
    check("paper: every tag but the last ends its sheet, and no sheet follows the last (break-after: page, page, auto)", (await breaks(page)) === "page,page,auto", await breaks(page));
    await page.emulateMedia({ media: null });
    // the question is open: an iPad draws its print preview late, and must still find the tags alone
    await print(page);
    sheets = await paper(page);
    check("paper: while the question is open the paper still holds the tags alone", sheets.length === 3 && sheets.every((s, i) => sheetOf(s, "tag_58x31") && flat(s.text) === flat(drawn[i].words)), sizesOf(sheets));
    await answer(page, "No");
    await page.click("#print-back"); await closed(page);
    sheets = await paper(page);
    check("paper: with the preview closed the PDF is A4 again and holds the list", sheets.length >= 1 && sheets.every(a4) && flat(sheets.map((s) => s.text).join("")).includes("ZZ.LBL.0001") && !/Артикул|DELARDI/.test(sheets.map((s) => s.text).join("")), sizesOf(sheets));

    // the dumbbell
    await layout(page, "dumbbell_56x13");
    await tick(page, ["ZZ.LBL.0006"]);
    await preview(page);
    sheets = await paper(page);
    const bells = await tagsIn(page, "#print-sheet");
    check("paper: four dumbbell tags give four sheets of 56 x 13 mm (158.74 x 36.85 pt, within a point)", sheets.length === 4 && sheets.every((s) => sheetOf(s, "dumbbell_56x13")), sizesOf(sheets));
    check("paper: each with its own tag and nothing else", sheets.length === 4 && sheets.every((s, i) => flat(s.text) === flat(bells[i].words)) && !sheets.some((s) => OF_THE_PAGE.test(s.text)), sheets.map((s, i) => [flat(s.text), flat(bells[i].words)]));
    check("paper: in the PDF itself the box around all that is filled in pure black, the dumbbell's QR, lies 1.75 to 9.625 mm across and 4.625 to 12.5 mm down on every sheet, its edges on the printer's dots", sheets.length === 4 && qrInPlace(sheets, "dumbbell_56x13"), sheets.map(qrOn));
    await page.emulateMedia({ media: "print" });
    const bell = await page.evaluate(() => [...document.querySelectorAll("#print-sheet .lbl-tag")].map((t) => { const r = t.getBoundingClientRect(); return [r.width, r.height]; }));
    check("paper: a dumbbell tag has its true size, and its outline is not on paper", bell.length === 4 && bell.every(([w, h]) => Math.abs(w - 56 * MM) < 0.1 && Math.abs(h - 13 * MM) < 0.1)
      && (await page.evaluate(() => [...document.querySelectorAll(".pv-outline")].every((o) => o.getClientRects().length === 0))), bell);
    check("paper: every dumbbell but the last ends its sheet (break-after: page, page, page, auto)", (await breaks(page)) === "page,page,page,auto", await breaks(page));
    await page.emulateMedia({ media: null });
    await page.keyboard.press("Escape"); await closed(page);
    check("paper: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // After the print window closes the page asks what printed, and records what the person confirms: nothing else.
  await run("asking", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await which(page, "all");
    await tick(page, 3);
    await preview(page);
    await standIn(page, true);
    await page.click("#print-go");
    check("asking: Print opens the browser's print window, once", (await page.evaluate(() => window.__prints)) === 1 && !(await page.$(".kit-dlg")), await page.evaluate(() => window.__prints));
    check("asking: while it is open nothing is asked and nothing is recorded, and leaving the page asks first", records().length === 0 && !(await page.$(".kit-dlg")) && (await warned(page)));
    await page.evaluate(() => window.__closePrint());
    await page.waitForSelector(".kit-dlg");
    let d = await dlg(page);
    check("asking: when it closes the page asks \"Did the tags print?\"", d.title === "Did the tags print?" && !!(await page.$("#ask-printed")), d);
    check("asking: with \"No\", \"Not all\" and \"Yes, all 3\"", d.buttons.join("|") === "No|Not all|Yes, all 3" && (await page.evaluate(() => document.activeElement.textContent)) === "Yes, all 3", d.buttons);
    check("asking: the question alone records nothing", records().length === 0);
    check("asking: leaving the page now asks first", await warned(page));
    await answer(page, "Yes, all 3", true);
    await page.waitForTimeout(150);
    check("asking: a press in the question's first 300 ms is taken for a double tap: nothing is sent", records().length === 0 && !!(await page.$("#ask-printed")));
    await answer(page, "Yes, all 3");
    await closed(page);
    const first = records();
    check("asking: \"Yes\" sends one record", first.length === 1, first.length);
    check("asking: with a batch reference, the layout, and of each piece its reference, its code and its price, and nothing more", first.length === 1 && shape(first[0]) === SHAPE && UUID.test(first[0].batch) && first[0].layout === "tag_58x31", first.map(shape));
    check("asking: the three pieces as they were drawn, in the list's order", first.length === 1 && sent(first[0]) === onFile(["ZZ.LBL.0001", "ZZ.LBL.0002", "ZZ.LBL.0003"]), first.map(sent));
    check("asking: the preview and the question are closed and nothing of them is left", nothing(await leftOf(page)), await leftOf(page));
    check("asking: it says \"3 tags recorded.\"", (await toastText(page)) === "3 tags recorded.", await toastText(page));
    await still(page);
    await page.waitForFunction(() => S.start && S.start.counts.no_tag === 20);
    check("asking: what was recorded is unticked", (await page.evaluate(() => S.chosen.size)) === 0 && (await picked(page)).length === 0 && (await words(page, "#chosen-count")) === "Nothing chosen", await words(page, "#chosen-count"));
    const rows = (await rowsOf(page)).slice(0, 4).map((r) => r.serial + ": " + r.tag);
    check("asking: their rows read \"Printed\" with today's date, the next one as before", rows.join(" | ") === ["ZZ.LBL.0001", "ZZ.LBL.0002", "ZZ.LBL.0003"].map((s) => s + ": Printed " + today()).join(" | ") + " | ZZ.LBL.0005: No tag yet", rows);
    check("asking: and the counts are read again", (await words(page, '#which [data-which="no_tag"]')) === "No tag yet 20", await words(page, "#which"));
    const mine = mock.prints.filter((r) => r.batch_id === first[0].batch);
    check("asking: the record: one row a piece, by the person, in the layout, none a reprint", mine.length === 3 && mine.every((r) => r.printed_by === "Zz Tessa Boss" && r.layout === "tag_58x31" && r.reprint === false), mine);
    check("asking: once it is recorded, leaving the page asks nothing", !(await warned(page)));

    // "No": nothing is sent, the ticks stay, the preview stays
    await tick(page, ["ZZ.LBL.0005", "ZZ.LBL.0006", "ZZ.LBL.0007"]);
    await preview(page);
    await print(page);
    await answer(page, "No");
    await page.waitForSelector(".kit-dlg", { state: "detached" });
    check("asking: \"No\" sends nothing, keeps the ticks and leaves the preview open", records().length === 1 && open(await leftOf(page)) && !(await leftOf(page)).asked && (await page.evaluate(() => S.chosen.size)) === 3, await leftOf(page));
    check("asking: the keyboard is back on Print, and leaving asks nothing", (await page.evaluate(() => document.activeElement.id)) === "print-go" && !(await warned(page)));
    // "Not all": the batch with every piece ticked; only the ticked ones are recorded
    await print(page);
    await answer(page, "Not all");
    await page.waitForSelector("#ask-some");
    d = await dlg(page);
    const boxes = () => page.$$eval("#ask-some li", (ls) => ls.map((l) => l.textContent.replace(/\s+/g, " ").trim().split(" ")[0] + ":" + l.querySelector("input").checked));
    check("asking: \"Not all\" lists the batch with every piece ticked", (await boxes()).join() === "ZZ.LBL.0005:true,ZZ.LBL.0006:true,ZZ.LBL.0007:true", await boxes());
    check("asking: with \"Back\" and \"Record the ticked ones\"", d.buttons.join("|") === "Back|Record the ticked ones" && d.title === "Which tags printed?", d);
    check("asking: a tick box is named by its piece", (await page.$$eval("#ask-some input", (is) => is.map((i) => i.closest("label").textContent.replace(/\s+/g, " ").trim()))).every((t, i) => t.startsWith(["ZZ.LBL.0005", "ZZ.LBL.0006", "ZZ.LBL.0007"][i]) && /Zz Brand/.test(t)));
    await answer(page, "Back", true);
    await page.waitForSelector("#ask-printed");
    check("asking: \"Back\" returns to the question, nothing sent", (await dlg(page)).buttons.join("|") === "No|Not all|Yes, all 3" && records().length === 1);
    await answer(page, "Not all");
    await page.waitForSelector("#ask-some");
    await page.click("#ask-some li:nth-child(2) label");
    check("asking: a piece is unticked there", (await boxes()).join() === "ZZ.LBL.0005:true,ZZ.LBL.0006:false,ZZ.LBL.0007:true", await boxes());
    await answer(page, "Record the ticked ones");
    await closed(page);
    const some = records();
    check("asking: \"Record the ticked ones\" sends only those", some.length === 2 && sent(some[1]) === onFile(["ZZ.LBL.0005", "ZZ.LBL.0007"]) && shape(some[1]) === SHAPE, some.map(sent));
    check("asking: a piece without a price is sent with price_uzs null, the key in place", some.length === 2 && "price_uzs" in some[1].pieces[0] && some[1].pieces[0].price_uzs === null, some[1] && some[1].pieces[0]);
    check("asking: each press of Print has a batch reference of its own", some.length === 2 && UUID.test(some[1].batch) && some[1].batch !== some[0].batch, some.map((c) => c.batch));
    await still(page);
    check("asking: the one that did not print stays ticked in the list, and it says \"2 tags recorded.\"", (await chosen(page)).join() === "ZZ.LBL.0006" && (await picked(page)).join() === "ZZ.LBL.0006" && (await words(page, "#chosen-count")) === "1 chosen"
      && (await toastText(page)) === "2 tags recorded." && nothing(await leftOf(page)), [await chosen(page), await toastText(page)]);

    // none ticked: nothing to record
    await tick(page, ["ZZ.LBL.0008"]);
    await preview(page);
    await print(page);
    await answer(page, "Not all");
    await page.waitForSelector("#ask-some");
    await page.click("#ask-some li:nth-child(1) label"); await page.click("#ask-some li:nth-child(2) label");
    const off = await page.evaluate(() => { const b = document.querySelector(".kit-dlg-actions .btn.primary"); b.click(); return b.disabled; });
    await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector(".kit-dlg-actions .btn.primary").click());
    check("asking: with no piece ticked \"Record the ticked ones\" is not available and sends nothing", off === true && records().length === 2 && !!(await page.$("#ask-some")));
    await page.click("#ask-some li:nth-child(2) label");
    check("asking: and is available again with one ticked", (await page.evaluate(() => document.querySelector(".kit-dlg-actions .btn.primary").disabled)) === false);
    await answer(page, "Back", true);
    await page.waitForSelector("#ask-printed");
    await answer(page, "No");
    await page.waitForSelector(".kit-dlg", { state: "detached" });
    check("asking: \"Back\" and \"No\" from there record nothing and leave the preview open", records().length === 2 && open(await leftOf(page)) && (await page.evaluate(() => S.chosen.size)) === 2);

    // a print started from the browser's own menu, with the preview open
    await page.evaluate(() => window.__closePrint());
    await page.waitForSelector("#ask-printed");
    check("asking: a print from the browser's own menu, with the preview open, is asked about too", (await dlg(page)).buttons.join("|") === "No|Not all|Yes, all 2");
    await page.evaluate(() => window.__closePrint());
    check("asking: a second print window while the question stands asks no second question", (await page.$$(".kit-dlg")).length === 1);
    await answer(page, "Yes, all 2");
    await closed(page);
    check("asking: and is recorded with a batch reference of its own", records().length === 3 && UUID.test(records()[2].batch) && new Set(records().map((c) => c.batch)).size === 3 && sent(records()[2]) === onFile(["ZZ.LBL.0006", "ZZ.LBL.0008"]), records().map((c) => c.batch));
    await still(page);
    // the list printed with no preview open asks nothing
    await page.evaluate(() => window.__closePrint());
    await page.waitForTimeout(100);
    check("asking: printing the list, with no preview open, asks nothing", !(await page.$(".kit-dlg")) && records().length === 3);

    // one tag: yes or no
    await tick(page, ["ZZ.LBL.0009"]);
    await layout(page, "dumbbell_56x13");
    await preview(page);
    await print(page);
    check("asking: for one tag the answers are \"No\" and \"Yes\"", (await dlg(page)).buttons.join("|") === "No|Yes", await dlg(page));
    await answer(page, "Yes");
    await closed(page);
    check("asking: the dumbbell's layout is the one recorded, and it says \"1 tag recorded.\"", records().length === 4 && records()[3].layout === "dumbbell_56x13" && sent(records()[3]) === onFile(["ZZ.LBL.0009"]) && (await toastText(page)) === "1 tag recorded."
      && mock.prints.filter((r) => r.batch_id === records()[3].batch).map((r) => r.layout).join() === "dumbbell_56x13", [records().length, await toastText(page)]);
    check("asking: no script errors", errors.length === 0, errors);
    await ctx.close();

    // in Russian
    const ru = await setup(browser, wide, { lang: "ru" });
    await tick(ru.page, 3);
    await preview(ru.page);
    await print(ru.page);
    d = await dlg(ru.page);
    check("asking: ru: the question", d.title === "Бирки напечатались?" && d.buttons.join("|") === "Нет|Не все|Да, все 3", d);
    check("asking: ru: nothing of it is left in English", (await latin(ru.page, ".kit-dlg", DATA())).length === 0, await latin(ru.page, ".kit-dlg", DATA()));
    await answer(ru.page, "Не все");
    await ru.page.waitForSelector("#ask-some");
    d = await dlg(ru.page);
    check("asking: ru: the list of the batch", d.title === "Какие бирки напечатались?" && d.buttons.join("|") === "Назад|Записать отмеченные" && (await latin(ru.page, ".kit-dlg", DATA())).length === 0, [d, await latin(ru.page, ".kit-dlg", DATA())]);
    await answer(ru.page, "Записать отмеченные");
    await closed(ru.page);
    check("asking: ru: it says how many were recorded", (await toastText(ru.page)) === "Записано: 3 бирки.", await toastText(ru.page));
    check("asking: ru: the count of tags in its three forms", (await ru.page.evaluate(() => [1, 2, 5, 21, 500].map((n) => pl(n, "tag")).join())) === "1 бирка,2 бирки,5 бирок,21 бирка,500 бирок");
    check("asking: ru: no script errors", ru.errors.length === 0, ru.errors);
    await ru.ctx.close();
    mock.reset();
  });

  // A record that fails, is refused or is sent twice: one row for a piece and a batch, and never a record nobody confirmed.
  await run("failing", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide);
    await tick(page, 3);
    await preview(page);
    await print(page);
    net.record = ["refused"];
    await answer(page, "Yes, all 3");
    await page.waitForSelector("#record-err");
    let d = await dlg(page);
    check("failing: a record that fails keeps the question open, with what went wrong", d.title === "The record is not confirmed" && (await failure(page)) === "Something went wrong on the server. Try again. The same print is never recorded twice."
      && (await page.getAttribute("#record-err", "role")) === "alert", [d, await failure(page)]);
    check("failing: with \"Leave unrecorded\" and \"Try again\"", d.buttons.join("|") === "Leave unrecorded|Try again" && (await page.evaluate(() => document.activeElement.textContent)) === "Try again", d.buttons);
    check("failing: nothing is recorded, the ticks and the preview stay, and leaving the page still asks first", mock.prints.every((r) => r.batch_id !== records()[0].batch) && open(await leftOf(page)) && (await page.evaluate(() => S.chosen.size)) === 3 && (await warned(page)));
    net.record = ["abort"];
    await answer(page, "Try again");
    await settled(page);
    check("failing: tried again without a connection, it says so", (await failure(page)) === "No connection. Check the Wi-Fi and try again. Try again. The same print is never recorded twice.", await failure(page));
    // the service records it and its answer is lost
    net.record = ["lost"];
    await answer(page, "Try again");
    await settled(page);
    const lost = records();
    check("failing: (the service has recorded the three, and its answer was lost)", lost.length === 3 && mock.prints.filter((r) => r.batch_id === lost[0].batch).length === 3, [lost.length, mock.prints.length]);
    net.record = [];
    await answer(page, "Try again");
    await closed(page);
    const all = records();
    check("failing: every try sends the same batch reference and the same pieces", all.length === 4 && new Set(all.map((c) => c.batch)).size === 1 && UUID.test(all[0].batch) && new Set(all.map(sent)).size === 1 && all.every((c) => shape(c) === SHAPE && c.layout === "tag_58x31"), all.map((c) => c.batch));
    check("failing: so there is one row for a piece and a batch, however often it was sent", mock.prints.filter((r) => r.batch_id === all[0].batch).length === 3 && mock.prints.filter((r) => r.batch_id === all[0].batch).every((r) => r.reprint === false), mock.prints.filter((r) => r.batch_id === all[0].batch).length);
    check("failing: and the page says what the person confirmed: \"3 tags recorded.\"", (await toastText(page)) === "3 tags recorded." && nothing(await leftOf(page)) && (await page.evaluate(() => S.chosen.size)) === 0 && !(await warned(page)), await toastText(page));
    await still(page);

    // a second press while the first is on its way
    await tick(page, 2);
    await preview(page);
    await print(page);
    net.record = [700];
    const n0 = records().length;
    await answer(page, "Yes, all 2");
    await page.waitForFunction(() => /Recording/.test(document.querySelector(".kit-dlg").textContent));
    const busy = await page.evaluate(() => ({ off: [...document.querySelectorAll(".kit-dlg-actions .btn")].every((b) => b.disabled || b.getAttribute("aria-disabled") === "true"), said: document.querySelector(".kit-dlg [role=status]").textContent }));
    await page.evaluate(() => { for (const b of document.querySelectorAll(".kit-dlg-actions .btn")) b.click(); recordPrinted(PV.batch, PV.tags.map((t) => t.piece)); printNow(); });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(100);
    check("failing: while a record is on its way the question says so and its buttons take nothing", busy.off && busy.said === "Recording…" && !!(await page.$(".kit-dlg")) && open(await leftOf(page)) && (await page.evaluate(() => window.__prints)) === 1, busy);
    await closed(page);
    check("failing: a second press while the first is on its way sends nothing", records().length === n0 + 1 && mock.prints.filter((r) => r.batch_id === records()[n0].batch).length === 2 && (await toastText(page)) === "2 tags recorded.", records().length - n0);
    await still(page);

    // "Not all", failed and tried again: the same pieces
    await tick(page, 3);
    await preview(page);
    await print(page);
    await answer(page, "Not all");
    await page.waitForSelector("#ask-some");
    await page.click("#ask-some li:nth-child(1) label");
    net.record = ["refused"];
    const n1 = records().length;
    await answer(page, "Record the ticked ones");
    await page.waitForSelector("#record-err");
    await answer(page, "Try again");
    await closed(page);
    check("failing: after \"Not all\", \"Try again\" sends the same batch and the same ticked pieces", records().length === n1 + 2 && records()[n1].batch === records()[n1 + 1].batch && sent(records()[n1]) === sent(records()[n1 + 1]) && records()[n1 + 1].pieces.length === 2, records().slice(n1).map(sent));
    await still(page);
    check("failing: and the one not ticked stays chosen", (await page.evaluate(() => S.chosen.size)) === 1);

    // an answer that is not the service's (a 404 from somewhere on the way) is a failure like the others
    await preview(page);
    await print(page);
    net.record = [{ foreign: "<html>Not here</html>", status: 404 }];
    const n2 = records().length;
    await answer(page, "Yes");
    await page.waitForSelector("#record-err");
    check("failing: an answer that is not the service's can be tried again", (await dlg(page)).buttons.join("|") === "Leave unrecorded|Try again" && (await failure(page)) === "Request failed (404) Try again. The same print is never recorded twice.", [await dlg(page), await failure(page)]);
    await answer(page, "Leave unrecorded", true);
    await page.waitForTimeout(100);
    check("failing: a press on the way out in the step's first 300 ms is a double tap too", !!(await page.$("#record-err")));
    await answer(page, "Try again");
    await closed(page);
    check("failing: tried again it is recorded", records().length === n2 + 2 && records()[n2].batch === records()[n2 + 1].batch && (await toastText(page)) === "1 tag recorded.");
    check("failing: no script errors but the refusals", errors.every((e) => /500|404/.test(e)), errors);
    await ctx.close();
    mock.reset();
  });

  // A record the database refuses (409): what is still on file can be recorded at once, on the same batch, without a reprint.
  await run("refused", async () => {
    const T = { en: { some: "Some tags cannot be recorded", none: "These tags cannot be recorded", err: NOT_ON_FILE, still: "The ticked tags can still be recorded, there is no need to print them again.", untick: "Untick the tags that did not print.", gone: GONE, buttons: "Leave unrecorded|Record the ticked ones", yes: "Yes, all 3", one: "Yes", left: LEFT, done: "2 tags recorded.", failed: "The record is not confirmed", again: "Leave unrecorded|Try again" },
      ru: { some: "Некоторые бирки нельзя записать", none: "Эти бирки нельзя записать", err: "Одного из изделий нет в базе с таким кодом. Загрузите список заново.", still: "Отмеченные бирки можно записать, печатать их заново не нужно.", untick: "Снимите отметку с бирок, которые не напечатались.", gone: "В базе больше нет с этим кодом.", buttons: "Оставить без записи|Записать отмеченные", yes: "Да, все 3", one: "Да", left: "Возможно, эти бирки не записаны. Проверьте список.", done: "Записано: 2 бирки.", failed: "Запись не подтверждена", again: "Оставить без записи|Повторить" } };
    for (const lang of ["en", "ru"]) for (const where of ["inside", "outside"]) {
      const t = T[lang], { ctx, page, errors } = await setup(browser, wide, { lang }), n = `refused: ${lang}, ${where} the filter`;
      await which(page, "all");
      await tick(page, 3);
      if (where === "outside") await brand(page, "Zz Other");
      await preview(page);
      offFile("ZZ.LBL.0002");                                            // gone after the preview was drawn
      await print(page);
      const asked = [callsOf("start").length, screens().length, byId().length];
      await answer(page, t.yes);
      await page.waitForSelector("#ask-refused");
      await still(page);
      check(`${n}: the batch's pieces are read by their ids, and the counts and the list again`, byId().length === asked[2] + 1 && byId()[asked[2]].filter.pieces.length === 3 && callsOf("start").length === asked[0] + 1 && screens().length === asked[1] + 1, [asked, byId().length]);
      let d = await dlg(page);
      check(`${n}: the batch opens with the piece that is gone unticked, marked and not to be ticked`, (await batchList(page)).join() === `ZZ.LBL.0001:true,ZZ.LBL.0002:false:off:${t.gone},ZZ.LBL.0003:true`, await batchList(page));
      check(`${n}: the title, the service's sentence above the list, what can be done, and the buttons`, d.title === t.some && (await said(page, "#ask-refused")) === t.err && (await said(page, "#ask-some")) === [t.err, t.still, t.untick].join(" ") && d.buttons.join("|") === t.buttons
        && (await page.evaluate(() => document.querySelector("#ask-refused").getBoundingClientRect().bottom <= document.querySelector("#ask-some ul").getBoundingClientRect().top)), d);
      check(`${n}: nobody is told to print these tags again`, !/print these|preview and print|напечатайте|заново откройте/i.test(d.body), d.body);
      check(`${n}: the piece lost its tick in the list, the others keep theirs, and nothing is recorded`, (await chosen(page)).join() === "ZZ.LBL.0001,ZZ.LBL.0003" && !mock.prints.some((r) => r.batch_id === records()[0].batch), await chosen(page));
      if (lang === "ru") check(`${n}: nothing is left in English`, (await latin(page, ".kit-dlg", DATA())).length === 0, await latin(page, ".kit-dlg", DATA()));
      await page.evaluate(() => { const i = document.querySelectorAll("#ask-some input")[1]; i.click(); });
      const pushed = await pushAway(page);
      check(`${n}: Escape, a tap beside it and Back leave it as it is`, pushed.length === 0 && (await batchList(page)).join() === `ZZ.LBL.0001:true,ZZ.LBL.0002:false:off:${t.gone},ZZ.LBL.0003:true`, [pushed, await batchList(page)]);
      await answer(page, d.buttons[1]);
      await closed(page);
      await still(page);
      const all = records();
      check(`${n}: the ticked ones are recorded on the same batch reference, in one more round and from one print`, all.length === 2 && all[0].batch === all[1].batch && sent(all[1]) === onFile(["ZZ.LBL.0001", "ZZ.LBL.0003"]) && mock.prints.filter((r) => r.batch_id === all[0].batch).length === 2 && (await page.evaluate(() => window.__prints)) === 1, all.map((c) => c.pieces.length));
      check(`${n}: it says so, nothing stays chosen and nothing is open`, (await toastText(page)) === t.done && nothing(await leftOf(page)) && (await page.evaluate(() => S.chosen.size)) === 0 && !(await warned(page)), await toastText(page));
      await brand(page, "");
      const rows = (await rowsOf(page)).filter((r) => /ZZ\.LBL\.000[123]$/.test(r.serial)).map((r) => r.serial + " " + r.tag.split(" ")[0]);
      check(`${n}: their rows read "Printed"`, rows.join() === ["ZZ.LBL.0001", "ZZ.LBL.0003"].map((x) => x + (lang === "ru" ? " Напечатана" : " Printed")).join(), rows);
      check(`${n}: no script errors but the refusal`, errors.every((e) => /409/.test(e)), errors);
      await ctx.close();
      mock.reset();
    }

    // another code on file, outside the filter; what was unticked before the refusal stays unticked; the way out
    {
      const { ctx, page, net } = await setup(browser, wide);
      await tick(page, ["ZZ.LBL.0001", "ZZ.LBL.0002", "ZZ.LBL.0003", "ZZ.LBL.0005"]);
      await brand(page, "Zz Other");
      await preview(page);
      const p = piece("ZZ.LBL.0001");
      p.tag_code = mock.tagCode(9000000888);
      await print(page);
      await answer(page, "Not all");
      await page.waitForSelector("#ask-some");
      await page.click("#ask-some li:nth-child(3) label");
      await answer(page, "Record the ticked ones");
      await page.waitForSelector("#ask-refused");
      check("refused: a piece that has another code on file is marked, and one unticked before stays unticked and can be ticked", (await batchList(page)).join() === `ZZ.LBL.0001:false:off:${GONE},ZZ.LBL.0002:true,ZZ.LBL.0003:false,ZZ.LBL.0005:true`, await batchList(page));
      check("refused: it is still in store, so it stays chosen, with the code that is on file now", (await page.evaluate(() => S.chosen.size)) === 4 && (await page.evaluate((id) => S.chosen.get(id).tag_code, p.piece_id)) === p.tag_code);
      // the second try is lost on its way: the step to try again, then the same pieces again
      net.record = ["abort"];
      await answer(page, "Record the ticked ones");
      await page.waitForSelector("#record-err");
      await answer(page, "Try again");
      await closed(page); await still(page);
      check("refused: a second try that fails is tried again with the same pieces and the same batch", records().length === 3 && new Set(records().map((c) => c.batch)).size === 1 && sent(records()[2]) === onFile(["ZZ.LBL.0002", "ZZ.LBL.0005"]), records().map(sent));
      await preview(page);
      check("refused: the next preview draws the piece with the code that is on file now", (await tagsIn(page, "#print-view")).map((x) => x.code).join() === [p.tag_code, piece("ZZ.LBL.0003").tag_code].join(), (await tagsIn(page, "#print-view")).map((x) => x.code));
      await ctx.close();
      mock.reset();
    }

    // none of the batch is left: nothing to record, and one way out
    for (const lang of ["en", "ru"]) {
      const t = T[lang], { ctx, page } = await setup(browser, wide, { lang });
      await tick(page, 1);
      await preview(page);
      offFile("ZZ.LBL.0001");
      await print(page);
      await answer(page, t.one);
      await page.waitForSelector("#ask-refused");
      const d = await dlg(page);
      check(`refused: ${lang}: with no tag left to record it says so, and only the way out can be pressed`, d.title === t.none && d.buttons.join("|") === t.buttons && !d.body.includes(t.still) && !d.body.includes(t.untick)
        && (await page.evaluate(() => { const [a, b] = document.querySelectorAll(".kit-dlg-actions .btn"); return !a.disabled && b.disabled && document.activeElement === a; })), d);
      if (lang === "ru") check("refused: ru: nothing of it is left in English", (await latin(page, ".kit-dlg", DATA())).length === 0, await latin(page, ".kit-dlg", DATA()));
      await answer(page, d.buttons[0]);
      await closed(page); await still(page);
      check(`refused: ${lang}: left, it says to check the list, and nothing is open`, (await toastText(page)) === t.left && nothing(await leftOf(page)) && !(await warned(page)) && records().length === 1, await toastText(page));
      await ctx.close();
      mock.reset();
    }

    // nothing found gone, the reading fails, or a wrong shape (400): the same batch can be sent again
    for (const lang of ["en", "ru"]) for (const [name, how, pieces] of [["a 409 with nothing found gone", [409, NOT_ON_FILE]], ["a 409 whose reading fails", [409, NOT_ON_FILE], "refused"], ["a 400", [400, "A tag code is 12 digits."]]]) {
      const t = T[lang], { ctx, page, net } = await setup(browser, wide, { lang });
      await tick(page, 3);
      await preview(page);
      if (pieces) offFile("ZZ.LBL.0002");
      await print(page);
      net.record = [{ say: how }]; if (pieces) net.pieces = [pieces];
      const reads = readsPosted();
      await answer(page, t.yes);
      await page.waitForSelector("#record-err");
      const d = await dlg(page), sentence = lang === "en" ? how[1] : how[0] === 409 ? t.err : "Код бирки состоит из 12 цифр.";
      check(`refused: ${lang}: ${name}: the question stays with the sentence and "Try again"`, d.title === t.failed && d.buttons.join("|") === t.again && (await failure(page)).startsWith(sentence) && !/preview|просмотр/i.test(await failure(page)), [d, await failure(page)]);
      check(`refused: ${lang}: ${name}: the ticks stay, and ${how[0] === 409 ? "the pieces were read" : "no piece is read"}`, (await page.evaluate(() => S.chosen.size)) === 3 && readsPosted() === reads + (how[0] === 409 ? 1 : 0));
      await answer(page, d.buttons[1]);
      if (pieces) { await page.waitForSelector("#ask-refused"); check(`refused: ${lang}: ${name}: the next try finds the piece that is gone`, (await batchList(page))[1] === `ZZ.LBL.0002:false:off:${t.gone}`, await batchList(page)); }
      else await closed(page);
      check(`refused: ${lang}: ${name}: "Try again" sent the same batch and the same pieces`, records().length === 2 && records()[0].batch === records()[1].batch && JSON.stringify(records()[0].pieces) === JSON.stringify(records()[1].pieces));
      await ctx.close();
      mock.reset();
    }
  });

  // Once Print was pressed only an answer ends the question: not Escape, not a tap beside it, not Back.
  await run("only an answer", async () => {
    const STEPS = [
      ["the question", "Did the tags print?", async (page) => { await print(page); }],
      ["the list of the batch", "Which tags printed?", async (page) => { await print(page); await answer(page, "Not all"); await page.waitForSelector("#ask-some"); await page.click("#ask-some li:nth-child(2) label"); }],
      ["a record that failed", "The record is not confirmed", async (page, net) => { await print(page); net.record = ["refused"]; await answer(page, "Yes, all 3"); await page.waitForSelector("#record-err"); }],
      ["a record on its way", "Did the tags print?", async (page, net) => { await print(page); net.record = [1500]; await answer(page, "Yes, all 3"); await page.waitForFunction(() => /Recording/.test(document.querySelector(".kit-dlg").textContent)); }],
      ["the pieces read after a refusal", "Did the tags print?", async (page, net) => { await print(page); net.record = [{ say: [409, NOT_ON_FILE] }]; net.pieces = [1500]; await rereading(page); await still(page); }],
    ];
    for (const [name, title, go] of STEPS) {
      const { ctx, page, net } = await setup(browser, wide);
      await tick(page, 3);
      await preview(page);
      await go(page, net);
      const bad = await pushAway(page);
      check(`only an answer: ${name}: Escape, a tap beside it and Back leave it open, post nothing and keep the batch`, bad.length === 0 && (await dlg(page)).title === title && open(await leftOf(page)) && (await page.evaluate(() => S.chosen.size)) === 3, [bad, await dlg(page)]);
      if (name === "the question") {
        await answer(page, "No");
        await page.waitForSelector(".kit-dlg", { state: "detached" });
        check("only an answer: \"No\" ends it: nothing sent, the preview and the ticks stay, the keyboard is on Print", records().length === 0 && open(await leftOf(page)) && !(await warned(page)) && (await page.evaluate(() => S.chosen.size === 3 && document.activeElement.id === "print-go" && PV.batch === null)));
        await page.keyboard.press("Escape"); await closed(page);
        check("only an answer: and Escape then closes the preview", nothing(await leftOf(page)));
      }
      if (name === "the list of the batch") check("only an answer: the list of the batch keeps what was unticked", (await batchList(page)).join() === "ZZ.LBL.0001:true,ZZ.LBL.0002:false,ZZ.LBL.0003:true", await batchList(page));
      if (/on its way|read after/.test(name)) {
        const off = await page.evaluate(() => [...document.querySelectorAll(".kit-dlg-actions .btn")].every((b) => b.getAttribute("aria-disabled") === "true"));
        await (/read after/.test(name) ? page.waitForSelector("#record-err") : closed(page));
        check(`only an answer: ${name}: the buttons take nothing until the answer is there, and it is not lost`, off && records().length === 1);
      }
      await ctx.close();
      mock.reset();
    }
  });

  // The browser never says that its print window has closed (no afterprint): the way out of the preview asks.
  await run("no afterprint", async () => {
    for (const [name, out] of [["Back", (page) => page.click("#print-back")], ["Escape", (page) => page.keyboard.press("Escape")], ["Print again", (page) => page.click("#print-go")]]) {
      const { ctx, page, errors } = await setup(browser, wide);
      await tick(page, 3);
      await preview(page);
      await standIn(page, true);
      await page.click("#print-go");
      const batch = await page.evaluate(() => PV.batch);
      check(`no afterprint: ${name}: once Print was pressed, leaving the page asks first`, !(await page.$(".kit-dlg")) && (await warned(page)));
      await out(page);
      await page.waitForSelector("#ask-printed");
      check(`no afterprint: ${name} on the preview raises the question instead, for the same print`, open(await leftOf(page)) && (await dlg(page)).buttons.join("|") === "No|Not all|Yes, all 3" && UUID.test(batch) && (await page.evaluate(() => PV.batch + PV.ask.batch)) === batch + batch && (await page.evaluate(() => window.__prints)) === 1, await dlg(page));
      if (name === "Back") {
        await answer(page, "Yes, all 3"); await closed(page);
        check("no afterprint: and \"Yes\" records that print", records().length === 1 && records()[0].batch === batch && (await toastText(page)) === "3 tags recorded.");
      } else {
        await answer(page, "No"); await page.waitForSelector(".kit-dlg", { state: "detached" });
        await page.click("#print-go");
        const next = await page.evaluate(() => PV.batch);
        check(`no afterprint: ${name}: after "No" a new press of Print is a new batch`, UUID.test(next) && next !== batch && (await page.evaluate(() => window.__prints)) === 2, [batch, next]);
      }
      check(`no afterprint: ${name}: no script errors`, errors.length === 0, errors);
      await ctx.close();
      mock.reset();
    }
  });

  // The record is on file and its answer was lost: tried again there is one row; left on purpose the page says so and reads.
  await run("lost answer", async () => {
    for (const lang of ["en", "ru"]) {
      const ru = lang === "ru", { ctx, page, net } = await setup(browser, wide, { lang });
      await which(page, "all");
      await tick(page, 1);
      await preview(page);
      await print(page);
      net.record = ["lost"];
      await answer(page, ru ? "Да" : "Yes");
      await page.waitForSelector("#record-err");
      const d = await dlg(page), batch = records()[0].batch, mine = () => mock.prints.filter((r) => r.piece_id === idOf("ZZ.LBL.0001"));
      check(`lost answer: ${lang}: the step says that the record is not confirmed, with its two buttons`, d.title === (ru ? "Запись не подтверждена" : "The record is not confirmed") && d.buttons.join("|") === (ru ? "Оставить без записи|Повторить" : "Leave unrecorded|Try again"), d);
      if (ru) check("lost answer: ru: nothing of it is left in English", (await latin(page, ".kit-dlg", DATA())).length === 0, await latin(page, ".kit-dlg", DATA()));
      const pushed = await pushAway(page);
      check(`lost answer: ${lang}: Escape, a tap beside it and Back do not throw it away`, pushed.length === 0, pushed);
      const asked = [callsOf("start").length, screens().length];
      if (!ru) {
        await answer(page, "Try again"); await closed(page);
        check("lost answer: tried again there is one row on file", mine().length === 1 && records().length === 2 && records()[1].batch === batch && (await toastText(page)) === "1 tag recorded.", mine());
        await ctx.close(); mock.reset();
        continue;
      }
      await answer(page, "Оставить без записи"); await closed(page); await still(page);
      check("lost answer: left on purpose, the page says that the tags may not be recorded", (await toastText(page)) === "Возможно, эти бирки не записаны. Проверьте список." && (await page.evaluate((x) => { const was = LANG; LANG = "en"; const s = tr(x) === x && x in RU; LANG = was; return s; }, LEFT)), await toastText(page));
      check("lost answer: nothing is open, leaving asks nothing, the tick stays", nothing(await leftOf(page)) && !(await warned(page)) && (await chosen(page)).join() === "ZZ.LBL.0001");
      check("lost answer: the counts and the list are read again, and the row shows what is on file", callsOf("start").length === asked[0] + 1 && screens().length === asked[1] + 1 && /^Напечатана /.test((await rowsOf(page))[0].tag), (await rowsOf(page))[0]);
      await preview(page); await print(page);
      await answer(page, "Да"); await closed(page);
      check("lost answer: printed once more it is a true reprint, a batch of its own", mine().length === 2 && mine().map((r) => r.reprint).join() === "false,true" && new Set(mine().map((r) => r.batch_id)).size === 2, mine());
      await ctx.close(); mock.reset();
    }
  });

  // A lock leaves nothing of a tag: not on screen, not for the paper, not in memory, and no open question.
  await run("locking", async () => {
    for (const [why, lose, status] of [["the right taken away (403)", () => mock.revoke("demo"), 403], ["a session that ended (401)", () => mock.expire(), 401]]) {
      mock.reset();
      const { ctx, page, errors } = await setup(browser, wide, { keep: true });
      await tick(page, 3);
      await preview(page);
      await print(page);
      lose();
      await answer(page, "Yes, all 3");
      await handedOver(page);
      check(`locking: ${why} at the record locks the page`, (await gates(page)).join() === "labels" && records().length === 1 && mock.prints.every((r) => r.batch_id !== records()[0].batch), await gates(page));
      check(`locking: ${why}: nothing of the preview, the paper or the question is left`, nothing(await leftOf(page)), await leftOf(page));
      const mem = await page.evaluate(() => ({ app: document.querySelector("#app").children.length, chosen: S.chosen.size, list: S.list, token: S.token, text: /ZZ\.LBL|20000/.test(document.body.innerText) }));
      check(`locking: ${why}: no piece on screen or in memory`, mem.app === 0 && mem.chosen === 0 && mem.list === null && mem.token === null && !mem.text, mem);
      const sheets = await paper(page);
      check(`locking: ${why}: and none on paper`, sheets.every((s) => a4(s) && !/ZZ\.LBL|DELARDI|Артикул/.test(s.text)), sizesOf(sheets));
      check(`locking: ${why}: leaving the page asks nothing`, !(await warned(page)));
      check(`locking: ${why}: no script errors but the refusal`, errors.every((e) => new RegExp(String(status)).test(e)), errors);
      await ctx.close();
    }
    // the page's own lock (the idle lock of a touch device), in every state of the preview
    const STEPS = [
      ["the preview", async () => {}],
      ["the question", async (page) => { await print(page); }],
      ["the list of the batch", async (page) => { await print(page); await answer(page, "Not all"); await page.waitForSelector("#ask-some"); }],
      ["a record on its way", async (page, net) => { await print(page); net.record = [600]; await answer(page, "Yes, all 3"); await page.waitForFunction(() => /Recording/.test(document.querySelector(".kit-dlg").textContent)); }],
      ["a record that failed", async (page, net) => { await print(page); net.record = ["refused"]; await answer(page, "Yes, all 3"); await page.waitForSelector("#record-err"); }],
      ["a record refused", async (page) => { offFile("ZZ.LBL.0002"); await print(page); await answer(page, "Yes, all 3"); await page.waitForSelector("#ask-refused"); }],
      ["the pieces read after a refusal", async (page, net) => { offFile("ZZ.LBL.0002"); await print(page); net.pieces = [600]; await rereading(page); }],
      ["a print window that never said it closed", async (page) => { await standIn(page, true); await page.click("#print-go"); }],
    ];
    for (const [name, go] of STEPS) {
      mock.reset();
      const { ctx, page, errors, net } = await setup(browser, wide, { keep: true });
      await tick(page, 3);
      await preview(page);
      await go(page, net);
      await page.evaluate(() => lockDown());
      await handedOver(page);
      check(`locking: a lock with ${name} open leaves nothing of it`, nothing(await leftOf(page)) && (await page.evaluate(() => document.querySelector("#app").children.length === 0 && S.chosen.size === 0 && !/ZZ\.LBL/.test(document.body.textContent))), await leftOf(page));
      await page.waitForTimeout(/on its way|read after/.test(name) ? 800 : 50);
      check(`locking: ${name}: nothing comes back afterwards, and leaving asks nothing`, nothing(await leftOf(page)) && !(await warned(page)) && (await page.evaluate(() => document.querySelector("#toast").textContent)) === "" && (await page.evaluate(() => S.chosen.size === 0 && S.list === null)), await leftOf(page));
      check(`locking: ${name}: no script errors`, errors.every((e) => /500|401|409/.test(e)), errors);
      await ctx.close();
    }
    // The kit clears what lies over a page that leaves for the sign-in (kitMenuClose), a tool's own dialog excepted: the
    // question goes with its preview all the same.
    mock.reset();
    const gone = await setup(browser, wide, { keep: true });
    await tick(gone.page, 3);
    await preview(gone.page);
    await print(gone.page);
    await answer(gone.page, "Not all");
    await gone.page.waitForSelector("#ask-some");
    await gone.page.evaluate(() => kitMenuClose());
    check("locking: a preview closed by the kit takes its question with it, and leaving asks nothing", nothing(await leftOf(gone.page)) && !(await warned(gone.page)) && (await gone.page.evaluate(() => S.chosen.size)) === 3 && records().length === 0 && gone.errors.length === 0, [await leftOf(gone.page), gone.errors]);
    await gone.ctx.close();
    // the word that a print takes 500 goes with a lock too
    mock.reset(); mock.upTo(612);
    const many = await setup(browser, wide, { keep: true });
    await many.page.click("#pieces thead .c-pick label");
    await which(many.page, "all"); await many.page.selectOption("#brand", "Zz Other"); await still(many.page);
    await many.page.click("#pieces thead .c-pick label");
    await many.page.click("#to-print");
    await many.page.waitForSelector(".kit-dlg");
    await many.page.evaluate(() => lockDown());
    check("locking: the word that a print takes 500 is closed by a lock", nothing(await leftOf(many.page)));
    await many.ctx.close();
    mock.reset();
  });

  // On a phone the question is a sheet from the bottom, and "Back" of the list of the batch lies where "No" of the question
  // comes: the second tap of a double tap is no answer.
  await run("double tap", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await tick(page, 3);
    await preview(page);
    await print(page);
    await answer(page, "Not all");
    await page.waitForSelector("#ask-some");
    await page.waitForTimeout(400);
    const at = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const back = await at(".kit-dlg-actions .btn:first-child");
    await page.touchscreen.tap(back.x, back.y); await page.touchscreen.tap(back.x, back.y);
    await page.waitForTimeout(100);
    const d = await dlg(page);
    check("double tap: 390 px: a double tap on \"Back\" opens the question again and does not answer \"No\"", !!d && d.title === "Did the tags print?" && (await page.evaluate(() => !!(PV && PV.ask && PV.batch))) && (await warned(page)), d);
    if (d) {
      const under = await page.evaluate(({ x, y }) => { const n = document.elementFromPoint(x, y); return n && n.textContent; }, back);
      check("double tap: 390 px: (\"No\" does lie where \"Back\" was)", under === "No", under);
      await answer(page, "No");
      check("double tap: 390 px: a tap on \"No\" later answers it: nothing recorded, the preview stays", !(await page.$(".kit-dlg")) && open(await leftOf(page)) && (await page.evaluate(() => PV.batch === null && PV.ask === null)) && records().length === 0 && !(await warned(page)));
    }
    check("double tap: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A print whose question was open when the page locked: the tab keeps how many tags it had and nothing else of it, and the
  // next start says, once, that it was not confirmed and may not be on record.
  await run("unconfirmed", async () => {
    const KEY = "labels_unconfirmed";
    const EN = (n) => `A print of ${n === 1 ? "1 tag" : `${n} tags`} was not confirmed before the page locked, so it may not be on record. The list shows what is on record.`;
    const RU = (said) => `Печать (${said}) не была подтверждена до блокировки страницы и могла не записаться. В списке показано то, что записано.`;
    const SAID = { en: { 1: EN(1), 3: EN(3) }, ru: { 1: RU("1 бирка"), 3: RU("3 бирки") } };
    const YES = { en: { 1: "Yes", 3: "Yes, all 3" }, ru: { 1: "Да", 3: "Да, все 3" } };
    // what the tab's storage holds, without the checks' own mark
    const tab = (page) => page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage).filter(([k]) => k !== "__seeded")));
    const only = (n) => JSON.stringify({ [KEY]: String(n) });
    const standing = (page) => words(page, "#print-lost");
    const noWord = async (page) => !(await page.$("#print-lost, .kit-dlg")) && (await page.evaluate((k) => sessionStorage.getItem(k), KEY)) === null;
    // the start after the sign-in says it, once: it stays until it is closed, and a reload does not bring it back
    async function saysIt(name, page, lang, n) {
      await loaded(page);
      await page.waitForSelector("#print-lost", { timeout: 2000 }).catch(() => {});
      check(`${name}: after the sign-in the page says that the print was not confirmed`, (await standing(page)) === SAID[lang][n], await standing(page));
      check(`${name}: and the tab no longer holds the number`, (await page.evaluate((k) => sessionStorage.getItem(k), KEY)) === null);
      await page.waitForTimeout(3300);                                 // longer than a passing word
      check(`${name}: it stands until it is closed`, (await standing(page)) === SAID[lang][n] && (await page.$$(".kit-dlg")).length === 1);
      await page.click(".kit-dlg-actions .btn").catch(() => {});
      check(`${name}: closed, the page is free to be used`, (await noWord(page)) && (await page.evaluate(() => !document.querySelector("#app").inert)));
      await page.reload(); await loaded(page);
      check(`${name}: a reload does not bring it back`, await noWord(page));
    }
    for (const lang of ["en", "ru"]) for (const n of [3, 1]) {
      // the service refuses the record: the session ended, or the right was taken away
      for (const [why, lose, back] of [["a 401 at the record", () => mock.expire(), () => mock.reset()], ["a 403 at the record", () => mock.revoke("demo"), () => mock.restore("demo")]]) {
        const name = `unconfirmed: ${lang}, ${n}: ${why}`;
        mock.reset();
        const { ctx, page, errors } = await setup(browser, wide, { keep: true, lang });
        await tick(page, n); await preview(page); await print(page);
        check(`${name}: before the lock the tab holds nothing of the print`, !(KEY in (await tab(page))), await tab(page));
        lose();
        await answer(page, YES[lang][n]);
        await handedOver(page);
        check(`${name}: the tab holds the number of tags and nothing else`, JSON.stringify(await tab(page)) === only(n) && records().length === 1, await tab(page));
        back();
        await login(page);
        await saysIt(name, page, lang, n);
        check(`${name}: no script errors`, errors.every((e) => /401|403/.test(e)), errors);
        await ctx.close();
      }
      // the kit ends the session by itself: the last touch on the device is 31 minutes old
      const name = `unconfirmed: ${lang}, ${n}: the kit's own end`;
      mock.reset();
      const { ctx, page, errors } = await setup(browser, wide, { keep: true, lang, hub: true });
      await tick(page, n); await preview(page); await print(page);
      const before = await tab(page);
      await Promise.all([page.waitForURL(HOME + "?**"), page.evaluate(() => { localStorage.setItem("delardi_last_active", String(Date.now() - 31 * 60000)); kitHubIdleCheck(); })]);
      check(`${name}: the page is at the sign-in, for idleness`, page.url() === HOME + "?next=labels&why=idle" && records().length === 0, page.url());
      // the session and the time of the last touch were there before; nothing else is new, and the new one is a number
      const held = await tab(page), news = Object.keys(held).filter((k) => held[k] !== before[k] && !(k === "labels_last_active" && /^\d{13}$/.test(held[k])));
      check(`${name}: the tab holds the number of tags and nothing else of the print`, news.join() === KEY && held[KEY] === String(n), [before, held]);
      await signInAgain(page);
      await saysIt(name, page, lang, n);
      check(`${name}: no script errors`, errors.length === 0, errors);
      await ctx.close();
    }

    // Lock in another tab, with a print window that never said it closed
    mock.reset();
    let x = await setup(browser, wide, { keep: true, hub: true });
    await tick(x.page, 3); await preview(x.page); await standIn(x.page, true); await x.page.click("#print-go");
    const other = await x.ctx.newPage();
    await other.route("**/*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Home</title>" }));
    await other.goto(HOME);
    await Promise.all([x.page.waitForURL(HOME + "?**"), other.evaluate(() => localStorage.removeItem("delardi_session"))]);
    check("unconfirmed: Lock in another tab, before the print window said it closed: the number is kept", (await tab(x.page))[KEY] === "3", await tab(x.page));
    await x.ctx.close();

    // the page's own lock in each step of the question
    for (const [step, go] of [["the list of the batch", async (page) => { await answer(page, "Not all"); await page.waitForSelector("#ask-some"); }],
      ["a record that failed", async (page, net) => { net.record = ["refused"]; await answer(page, "Yes, all 3"); await page.waitForSelector("#record-err"); }],
      ["a record on its way", async (page, net) => { net.record = [600]; await answer(page, "Yes, all 3"); }]]) {
      mock.reset();
      x = await setup(browser, wide, { keep: true });
      await tick(x.page, 3); await preview(x.page); await print(x.page); await go(x.page, x.net);
      await x.page.evaluate(() => lockDown()); await handedOver(x.page);
      check(`unconfirmed: a lock over ${step} keeps the number and nothing else`, JSON.stringify(await tab(x.page)) === only(3), await tab(x.page));
      await x.ctx.close();
    }

    // nothing pending: nothing kept, nothing said
    const quiet = [["no preview", async () => {}], ["a preview that was not printed", async (page) => { await tick(page, 3); await preview(page); }],
      ["a question answered \"Yes\"", async (page) => { await tick(page, 3); await preview(page); await print(page); await answer(page, "Yes, all 3"); await closed(page); await still(page); }],
      ["a question answered \"Not all\"", async (page) => { await tick(page, 3); await preview(page); await print(page); await answer(page, "Not all"); await page.waitForSelector("#ask-some"); await page.click("#ask-some li:nth-child(1) label"); await answer(page, "Record the ticked ones"); await closed(page); await still(page); }],
      ["a question answered \"No\"", async (page) => { await tick(page, 3); await preview(page); await print(page); await answer(page, "No"); await page.waitForSelector(".kit-dlg", { state: "detached" }); }],
      ["a print left unrecorded", async (page, net) => { await tick(page, 3); await preview(page); await print(page); net.record = ["refused"]; await answer(page, "Yes, all 3"); await page.waitForSelector("#record-err"); await answer(page, "Leave unrecorded"); await closed(page); await still(page); }]];
    for (const [name, go] of quiet) {
      mock.reset();
      x = await setup(browser, wide, { keep: true });
      await go(x.page, x.net);
      await x.page.evaluate(() => lockDown()); await handedOver(x.page);
      const held = await tab(x.page);
      await login(x.page); await loaded(x.page);
      check(`unconfirmed: a lock after ${name} keeps nothing in the tab, and the next start says nothing`, JSON.stringify(held) === "{}" && (await noWord(x.page)), held);
      await x.ctx.close();
      mock.reset();
      x = await setup(browser, wide, { keep: true, hub: true });
      await go(x.page, x.net);
      await Promise.all([x.page.waitForURL(HOME + "?**"), x.page.evaluate(() => kitHubEnd("labels", "", "idle"))]);
      const kit = await tab(x.page);
      await signInAgain(x.page); await loaded(x.page);
      check(`unconfirmed: the kit's own end after ${name} keeps nothing of it, and the next start says nothing`, !(KEY in kit) && (await noWord(x.page)), kit);
      await x.ctx.close();
    }

    // a start that fails first: the sentence waits for the one that comes
    mock.reset();
    x = await setup(browser, wide, { keep: true });
    await tick(x.page, 3); await preview(x.page); await print(x.page);
    await x.page.evaluate(() => lockDown()); await handedOver(x.page);
    mock.failNext = "start";
    await login(x.page); await x.page.waitForSelector("#start-err");
    check("unconfirmed: a start that failed says its own error only, and the number stays", !(await x.page.$("#print-lost")) && (await x.page.evaluate((k) => sessionStorage.getItem(k), KEY)) === "3");
    await x.page.click("#start-err .btn"); await loaded(x.page);
    check("unconfirmed: and the start that comes says it", (await standing(x.page)) === EN(3), await standing(x.page));
    await x.ctx.close();

    // the numbers in both languages, with the three Russian forms
    for (const [lang, want] of [["en", { 1: EN(1), 2: EN(2), 21: EN(21), 500: EN(500) }], ["ru", { 1: RU("1 бирка"), 2: RU("2 бирки"), 5: RU("5 бирок"), 11: RU("11 бирок"), 21: RU("21 бирка"), 22: RU("22 бирки"), 500: RU("500 бирок") }]]) {
      mock.reset();
      x = await setup(browser, wide, { keep: true, lang });
      const got = {};
      for (const n of Object.keys(want)) { await x.page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [KEY, n]); await x.page.reload(); await loaded(x.page); got[n] = await standing(x.page); }
      check(`unconfirmed: ${lang}: the sentence with ${Object.keys(want).join(", ")} tags`, JSON.stringify(got) === JSON.stringify(want), got);
      await x.ctx.close();
    }

    // a tab that lets nothing be stored: nothing is kept, and the lock is a lock all the same
    mock.reset();
    x = await setup(browser, wide, { keep: true });
    await tick(x.page, 3); await preview(x.page); await print(x.page);
    await x.page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("denied"); }; lockDown(); });
    await handedOver(x.page);
    check("unconfirmed: storage blocked: nothing is kept and nothing breaks", !(KEY in (await tab(x.page))) && nothing(await leftOf(x.page)) && x.errors.length === 0, x.errors);
    await x.ctx.close();
    mock.reset();
  });

  // A piece ticked here and recorded by somebody else meanwhile: the page sends it all the same, and the record calls it a reprint.
  await run("reprint", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await tick(page, 2);
    mock.print(mock.pieces[0], { printed_at: new Date().toISOString(), printed_by: "Zz Rita Rep" });
    await preview(page);
    check("reprint: a piece somebody else has printed meanwhile is still drawn", (await serialsIn(page, "#print-view")).join() === "ZZ.LBL.0001,ZZ.LBL.0002");
    await print(page);
    await answer(page, "Yes, all 2");
    await closed(page);
    const mine = mock.prints.filter((r) => r.batch_id === records()[0].batch).map((r) => mock.pieces.find((p) => p.piece_id === r.piece_id).serial + ":" + r.reprint);
    check("reprint: the page sends it all the same, and the record marks it a reprint and the other not", records().length === 1 && sent(records()[0]) === onFile(["ZZ.LBL.0001", "ZZ.LBL.0002"]) && mine.join() === "ZZ.LBL.0001:true,ZZ.LBL.0002:false", mine);
    await still(page);
    // a tag printed again from "All in store"
    await which(page, "all");
    await tick(page, ["ZZ.LBL.0001"]);
    await preview(page); await print(page);
    await answer(page, "Yes");
    await closed(page);
    check("reprint: a tag printed again is a reprint with a batch of its own", records().length === 2 && records()[1].batch !== records()[0].batch && mock.prints.filter((r) => r.batch_id === records()[1].batch).map((r) => r.reprint).join() === "true");
    check("reprint: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
  });

  // Both languages at 360, 768 and 1280 px: the preview in both layouts, the question, the list of the batch, a failure and the way
  // out of it, a refusal in its three forms.
  await run("preview sizes", async () => {
    const VIEWS = [
      ["58 with a note", "tag_58x31", "#print-view", async () => {}],
      ["58", "tag_58x31", "#print-view", async () => {}, 3],
      ["dumbbell with notes", "dumbbell_56x13", "#print-view", async () => {}],
      ["dumbbell", "dumbbell_56x13", "#print-view", async () => {}, 3],
      ["the question", "tag_58x31", ".kit-dlg", async (page) => { await print(page); }],
      ["not all", "tag_58x31", ".kit-dlg", async (page) => { await print(page); await page.waitForTimeout(340); await page.click(".kit-dlg-actions .btn:nth-child(2)"); await page.waitForSelector("#ask-some"); }],
      ["a failure", "tag_58x31", ".kit-dlg", async (page, net) => { await print(page); net.record = ["refused"]; await page.waitForTimeout(340); await page.click(".kit-dlg-actions .btn.primary"); await page.waitForSelector("#record-err"); }],
      ["a refusal", "tag_58x31", ".kit-dlg", async (page) => { await print(page); offFile("ZZ.LBL.0002"); piece("ZZ.LBL.0009").tag_code = mock.tagCode(9000000888); await page.waitForTimeout(340); await page.click(".kit-dlg-actions .btn.primary"); await page.waitForSelector("#ask-refused"); }],
      ["a refusal with none left", "tag_58x31", ".kit-dlg", async (page) => { await print(page); offFile("ZZ.LBL.0001"); await page.waitForTimeout(340); await page.click(".kit-dlg-actions .btn.primary"); await page.waitForSelector("#ask-refused"); }, 1],
      ["a refusal with nothing gone", "tag_58x31", ".kit-dlg", async (page, net) => { await print(page); net.record = [{ say: [409, NOT_ON_FILE] }]; await page.waitForTimeout(340); await page.click(".kit-dlg-actions .btn.primary"); await page.waitForSelector("#record-err"); }],
      ["left after a failure", "tag_58x31", "#toast", async (page, net) => { await print(page); net.record = ["refused"]; await page.waitForTimeout(340); await page.click(".kit-dlg-actions .btn.primary"); await page.waitForSelector("#record-err");
        await page.waitForTimeout(340); await page.click(".kit-dlg-actions .btn:first-child"); await closed(page); await still(page); await page.waitForTimeout(250); }],
      ["not confirmed before a lock", "tag_58x31", ".kit-dlg", async (page) => { await print(page); await page.evaluate(() => lockDown()); await login(page); await loaded(page); await page.waitForSelector("#print-lost"); await page.waitForTimeout(250); }],
      ["left the store", "tag_58x31", "#print-view", async () => {}, 0, () => { piece("ZZ.LBL.0002").state = "sold"; }],
    ];
    for (const lang of ["en", "ru"]) for (const w of [360, 768, 1280]) for (const [name, lay, root, go, few, meanwhile] of VIEWS) {
      mock.reset();
      const { ctx, page, errors, net } = await setup(browser, { width: w, height: w === 1280 ? 800 : w === 768 ? 1024 : 740 }, { lang, keep: true });
      await layout(page, lay);
      await tick(page, few || 9);                                      // nine: the long name, the long price, no price, a material without a word
      if (meanwhile) meanwhile();
      await preview(page);
      await go(page, net);
      const bad = await sizes(page, root);
      check(`sizes: ${lang} ${w} px, ${name}: no sideways scroll bar, controls of 44 px, no text under 11 px, nothing outside the window`, bad.length === 0 && (await noHScroll(page)), bad.slice(0, 8));
      if (root === "#print-view") {
        const head = await page.evaluate(() => { const h = document.querySelector("#print-view .pv-head").getBoundingClientRect(), b = [...document.querySelectorAll("#print-back, #print-go")].map((n) => n.getBoundingClientRect()), body = document.querySelector("#print-view .pv-body");
          const before = h.top; body.scrollTop = body.scrollHeight; const tags = [...document.querySelectorAll("#print-view .lbl-tag")].map((t) => t.getBoundingClientRect()), last = tags[tags.length - 1];
          return { row: Math.abs(b[0].top - b[1].top) < 1, high: h.height, stays: Math.abs(document.querySelector("#print-view .pv-head").getBoundingClientRect().top - before) < 0.5, end: last.bottom <= window.innerHeight + 0.5 && last.top >= h.bottom - 0.5, k: tags[0].width / (parseFloat(document.querySelector("#print-view .lbl-tag").style.width) * 96 / 25.4), vh: window.innerHeight }; });
        check(`sizes: ${lang} ${w} px, ${name}: Back and Print stand in one row at the top, which stays while the tags scroll and takes under a fifth of the window`, head.row && head.stays && head.high < head.vh / 5 && head.high <= 96, head);
        check(`sizes: ${lang} ${w} px, ${name}: the last tag can be scrolled into sight, and the tags are enlarged`, head.end && head.k >= 1.3, head);
        if (few) check(`sizes: ${lang} ${w} px, ${name}: no notes`, !(await page.$("#print-notes")));
        else check(`sizes: ${lang} ${w} px, ${name}: the notes are there`, (await notes(page)).length >= (lay === "dumbbell_56x13" ? 2 : 1), await notes(page));
        await page.evaluate(() => { document.querySelector("#print-view .pv-body").scrollTop = 0; });
      }
      await shot(page, `p-${lang}-${w}-${name.replace(/\W+/g, "-")}`);
      if (lang === "ru") { const en = await latin(page, root, DATA()); check(`sizes: ru ${w} px, ${name}: nothing is left in English`, en.length === 0, en); }
      check(`sizes: ${lang} ${w} px, ${name}: no script errors`, /after a failure|^a failure/.test(name) ? errors.every((e) => /500/.test(e)) : /^a refusal/.test(name) ? errors.every((e) => /409/.test(e)) : errors.length === 0, errors);
      await ctx.close();
    }
    mock.reset();
  });

  // The named states of qa/states.js that belong to the preview (the shared suites of Task 8 open them).
  await run("preview states", async () => {
    const mine = STATES.filter((s) => s.kind === "panel");
    check("states: the six of the preview and the question, by name", mine.map((s) => s.name).join() === "preview-58,preview-dumbbell,preview-notes,ask-printed,ask-some,record-failed", mine.map((s) => s.name));
    for (const st of mine) {
      mock.reset();
      if (st.prep) st.prep(mock);
      const { ctx, page, errors } = await setup(browser, wide, { keep: true, wait: false });
      await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && !!document.querySelector("main") && !document.querySelector("main [aria-busy=true]"));
      if (st.act) await st.act(page, mock);
      for (const sel of st.here) await page.waitForSelector(sel, { timeout: 3000 }).catch(() => {});
      const there = await page.evaluate((sels) => sels.filter((s) => !document.querySelector(s)), st.here.concat(st.scope));
      check(`states: ${st.name} opens and draws ${st.here.join(", ")} in ${st.scope}`, there.length === 0 && (st.errs ? errors.every((e) => /500/.test(e)) : errors.length === 0) && (await page.evaluate((s) => !!document.querySelector(s).querySelector("*"), st.scope)), [there, errors]);
      await ctx.close();
    }
    mock.reset();
  });
};
