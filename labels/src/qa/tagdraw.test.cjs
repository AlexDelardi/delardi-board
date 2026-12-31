// Checks for labels/src/tagdraw.js and css/tags.css (how a tag is drawn, in its two layouts) in a browser. tagdraw.html is
// a bare page with the three scripts and the stylesheet; it is opened from the file, tags are drawn on it at their true
// size and measured there in millimetres from the tag's top left corner. Brand names are public; every serial, article,
// name, price and code is invented (the codes are those of fixtures/qr.json, so segno's squares are at hand).
// Run from anywhere:  node labels/src/qa/tagdraw.test.cjs   (qa/run-all.sh runs this)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), { pathToFileURL } = require("url");

let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const finish = () => { console.log("\n" + pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0); };

const SRC = path.join(__dirname, ".."), ROOT = path.join(SRC, "..", "..");
const missing = ["tagdraw.js", "css/tags.css", "qa/tagdraw.html"].filter((f) => !fs.existsSync(path.join(SRC, f)));
if (missing.length) { check("tagdraw.js, css/tags.css and qa/tagdraw.html are there", false, "no " + missing.join(", no ")); finish(); }

const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "qr.json"), "utf8"));
const SEGNO = new Map(FIX.map((f) => [f.code, f.rows]));
const NAMES = ["priceFull", "priceMln", "caratText", "materialText", "nameWithoutBrand"];
const W = new Function(fs.readFileSync(path.join(SRC, "tagwords.js"), "utf8") + "\n; return { " + NAMES.join(", ") + " };")();

// ---------------------------------------------------------------------------------------------------------- the pieces
// A piece as the list gives it. The drawing reads tag_code, brand, article, serial, size, price_uzs, barcode, name_ru,
// metal_keys and carat; the other keys are here because the list gives them.
const piece = (over) => Object.assign({ piece_id: 1, tag_code: null, brand: "Zz Brand", article: "ZZ12345", serial: "ZY000000", size: "52",
  state: "in_stock", price_uzs: 115171875, barcode: "6000000000017", name_ru: "Серьги Zz Brand Aurelle, белое золото, бриллианты",
  category: "jewellery", retail_category: "earrings", metal_keys: ["white_gold"], carat: 0.45, arrived: "2026-11-16", tag: null, last: null, prints: 0 }, over);
const BRANDS = ["Messika", "Dinh Van", "Stephen Webster", "Chimento", "Leo Pizzo", "Fabio Collection", "Genius", "Palmiero", "Bulgari", "Hublot",
  "Gerald Charles", "Chronoswiss", "Girard-Perregaux", "Cyrus", "Akillis", "Vhernier", "Franck Muller", "APM Monaco"];
const MIXES = ["white_gold", "yellow_gold", "rose_gold", "steel", "white_gold+rose_gold", "rubber", "titanium", "leather",
  "white_gold+yellow_gold+rose_gold", "rose_gold+steel", "rubber+leather", "yellow_gold+rose_gold", "titanium+aluminium", "silver", "ceramic",
  "yellow_gold+steel", "rose_gold+titanium", "white_gold+yellow_gold", "ceramic+gold", "titanium+ceramic", "titanium+gold", "steel+ceramic",
  "ceramic+carbon", "platinum", "steel+titanium"];
const THREE_GOLDS = ["white_gold", "yellow_gold", "rose_gold"];
const SERIAL_28 = "000.ZZ.0000.ZZ-ZZZ00.00.0000", WIDE_28 = "MW".repeat(14);
const SIGN_EARLY = ["ZZ-WMZZ00AB00CD00EF00GH00KLMN", "A-00000000000011111111111111"];
const NAME_110 = "Цепь Zz Brand Aurelle Rivière из белого и розового золота 18 карат с бриллиантами круглой огранки, длина 42 см";
const PIECES = [
  ["a short one", piece({})],
  ...BRANDS.map((b) => ["the brand " + b, piece({ brand: b, name_ru: "Кольцо " + b + " Aurelle, белое золото" })]),
  ...MIXES.map((m) => ["the materials " + m, piece({ metal_keys: m.split("+") })]),
  ["a 28-character serial, three golds and carats", piece({ serial: SERIAL_28, metal_keys: THREE_GOLDS, carat: 12.345 })],
  ["a 28-character serial without a sign, three golds and carats", piece({ serial: "ZZ00000000000011111111111199", metal_keys: THREE_GOLDS, carat: 2 })],
  ["a 28-character serial, rose gold and steel, and carats", piece({ serial: SERIAL_28, metal_keys: ["rose_gold", "steel"], carat: 1.5 })],
  ["a 28-character serial and article of wide letters", piece({ serial: WIDE_28, article: WIDE_28, metal_keys: ["rose_gold", "steel"] })],
  ["a serial of 29 with its only sign near the start", piece({ serial: SIGN_EARLY[0], metal_keys: THREE_GOLDS, carat: 2 })],
  ["a serial of 28, A- and 26 digits", piece({ serial: SIGN_EARLY[1] })],
  ["a price of 1 250 000 000", piece({ price_uzs: 1250000000 })],
  ["a price of 850 000", piece({ price_uzs: 850000 })],
  ["a 110-character name", piece({ name_ru: NAME_110 })],
  ["no size", piece({ size: null })],
  ["no barcode", piece({ barcode: null })],
  ["no carats", piece({ carat: null })],
  ["no article", piece({ article: null })],
  ["no price", piece({ price_uzs: null })],
  ["no material on file", piece({ metal_keys: [] })],
  ["nothing but a code, a brand and a serial", piece({ article: null, size: null, price_uzs: null, barcode: null, name_ru: "", metal_keys: [], carat: null })],
  ["an unknown metal key", piece({ metal_keys: ["bronze"] })],
].map(([name, p], i) => ({ name, piece: Object.assign(p, { piece_id: i + 1, tag_code: FIX[i].code }) }));
const UNKNOWN = "an unknown metal key";

// What the plan gives each layout, and the font sizes in points each part may have: [the smallest, the largest].
const LAYOUTS = [
  { id: "tag_58x31", w: 58, h: 31, qrDots: 4, name: { en: "Tag 58 × 31 mm", ru: "Бирка 58 × 31 мм" }, printer: "Godex tags 58x31", high: 0 },
  { id: "dumbbell_56x13", w: 56, h: 13, qrDots: 3, name: { en: "Dumbbell 56 × 13 mm", ru: "Гантель 56 × 13 мм" }, printer: "Godex dumbbell 56x13", high: 3.5 },
];
const SIZES = {
  tag_58x31: { shop: [8, 8], brand: [3.8, 6.2], name: [5, 5], label: [5, 5], article: [3.8, 5.4], serial: [3.8, 5.4], size: [3.8, 5.4], price: [3.8, 9], code: [4, 4], barcode: [3.8, 3.8] },
  dumbbell_56x13: { brand: [3.2, 4.2], code: [4.6, 4.6], serial: [3.4, 5.4], material: [3.4, 4.5], carats: [3.4, 4.5], price: [3.8, 5.6] },
};
const BOLD = ["shop", "brand", "article", "serial", "size", "price"];
const FONT = "Arial, \"Liberation Sans\", sans-serif";
const T = 0.02;                          // mm: what a position may be off by (the browser lays out in 64ths of a pixel)
// The dumbbell's paper, measured on the roll of 30 Dec 2026: an end has its full height for 16.2 mm and curves in to the
// neck, which begins at 21 mm and is cut in 3.6 mm at the top and at the foot; the right half mirrors the left.
const PAPER = { full: 16.2, neck: 21, edge: 3.6 };
const SPARE = 0.5;                       // mm of paper around every line and the QR: what a print may be off by
// The printer sets a dumbbell 3.5 mm above its place on the sheet (tagdraw.js, high): what is drawn at y lands on the tag at y - HIGH.
const HIGH = LAYOUTS[1].high;
function onPaper(x, y) {
  const a = Math.min(x, 56 - x), b = Math.min(y, 13 - y);
  if (a < 0 || b < 0) return false;
  if (a <= PAPER.full) return true;
  if (a >= PAPER.neck) return b >= PAPER.edge;
  const mid = (PAPER.full + PAPER.neck) / 2;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {         // the point of the curve at this x
    const t = (lo + hi) / 2, u = 1 - t, at = u * u * u * PAPER.full + 3 * u * t * mid + t * t * t * PAPER.neck;
    if (at < a) lo = t; else hi = t;
  }
  return b >= PAPER.edge * (3 * lo * lo - 2 * lo * lo * lo);
}
// The letters of a line: from the top of a capital (0.73 of the size above the baseline) to the foot of a "р" (0.22 under it).
const letters = (t) => ({ x: t.ink.x, w: t.ink.w, y: t.base - 0.73 * t.pt * 25.4 / 72, h: 0.95 * t.pt * 25.4 / 72 });
// The corners of what is drawn that lie off the paper, once the printer has set it.
const cornersOff = (b) => [[b.x - SPARE, b.y - SPARE], [b.x + b.w + SPARE, b.y - SPARE], [b.x - SPARE, b.y + b.h + SPARE], [b.x + b.w + SPARE, b.y + b.h + SPARE]].filter(([x, y]) => !onPaper(x, y - HIGH)).length;

// ------------------------------------------------------------------------------------------------- measuring, in the page
// measure(piece, layoutId) draws one tag, measures it and takes it away again. Lengths are mm from the tag's corner.
// `enlarge` ("zoom" or "transform") draws it four times enlarged that way first, as a preview would.
function inPage() {
  const MM = 25.4 / 96;
  window.measure = (piece, layoutId, enlarge) => {
    let made;
    try { made = tagNode(piece, layoutId); } catch (e) { return { threw: e instanceof Error ? e.message : "not an Error" }; }
    const node = made.node;
    if (enlarge === "zoom") node.style.zoom = "4";
    if (enlarge === "transform") Object.assign(node.style, { transform: "scale(4)", transformOrigin: "0 0" });
    document.body.appendChild(node);
    const o = node.getBoundingClientRect(), cs = getComputedStyle(node);
    const rect = (r) => ({ x: (r.left - o.left) * MM, y: (r.top - o.top) * MM, w: r.width * MM, h: r.height * MM });
    const texts = [...node.querySelectorAll(".tbox")].map((el) => {
      const range = document.createRange(), s = getComputedStyle(el), r = el.getBoundingClientRect(), text = el.textContent, mark = document.createElement("span");
      range.selectNodeContents(el);
      const ink = rect(range.getBoundingClientRect()), widths = [el.scrollWidth, el.clientWidth];
      // the baseline: an empty mark at the end of the line stands on it
      mark.style.cssText = "display: inline-block; width: 0; height: 0;";
      el.appendChild(mark);
      const base = (mark.getBoundingClientRect().bottom - o.top) * MM;
      mark.remove();
      // the size a text is seen at: the size it is laid out at, times what its box is seen smaller than it is laid out
      return { part: el.dataset.part, text, box: rect(r), ink, base,
        pt: parseFloat(s.fontSize) * 0.75 * r.width / parseFloat(s.width), weight: s.fontWeight, family: s.fontFamily, colour: s.color, scrollWidth: widths[0], clientWidth: widths[1],
        elements: el.childElementCount, plain: s.textTransform === "none" && s.letterSpacing === "normal" && s.fontStyle === "normal" && s.backgroundColor === "rgba(0, 0, 0, 0)" && s.borderTopWidth === "0px" };
    });
    const qrs = [...node.querySelectorAll("svg.qr")], svg = qrs[0], shapes = svg ? [...svg.querySelectorAll("*")].filter((s) => typeof s.isPointInFill === "function") : [];
    const squares = [];
    for (let r = 0; r < 21; r++) {
      let row = "";
      for (let c = 0; c < 21; c++) row += shapes.some((s) => s.isPointInFill(new DOMPoint(c + 0.5, r + 0.5))) ? "1" : "0";
      squares.push(row);
    }
    const out = {
      tag: node.tagName, classes: [...node.classList], w: o.width * MM, h: o.height * MM, texts, notes: made.notes,
      others: [...node.children].filter((el) => !el.matches(".tbox, svg.qr")).length + [...node.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()).length,
      plain: cs.backgroundColor === "rgba(0, 0, 0, 0)" && cs.borderTopWidth === "0px" && cs.paddingLeft === "0px" && cs.outlineStyle === "none" && cs.display === "block",
      qrs: qrs.length, qr: svg ? rect(svg.getBoundingClientRect()) : null, viewBox: svg ? svg.getAttribute("viewBox") : null, squares,
      fills: [...new Set(shapes.map((s) => getComputedStyle(s).fill))], own: typeof qrMatrix === "function" ? qrMatrix(piece.tag_code) : null,
    };
    node.remove();
    return out;
  };
  // The width in mm a text really takes when the browser sets it in a tag at that size: laid out, not asked of a canvas.
  window.laidOut = (text, pt, bold, layoutId) => {
    const node = tagNode(Object.assign({}, window.SHORT), layoutId).node, box = node.querySelector(".tbox"), range = document.createRange();
    document.body.appendChild(node);
    const seen = box.getBoundingClientRect().width / parseFloat(getComputedStyle(box).width);   // what the box is seen smaller than it is laid out
    box.textContent = text; box.style.fontSize = pt / seen + "pt"; box.style.fontWeight = bold ? "700" : "400"; box.style.width = "auto";
    range.selectNodeContents(box);
    const w = range.getBoundingClientRect().width * MM;
    node.remove();
    return w;
  };
}

// ---------------------------------------------------------------------------------------------------------- the checks
const intersects = (a, b, by = T) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > by && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > by;
const grown = (r, by) => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });
const onGrid = (v) => Math.abs(v / 0.125 - Math.round(v / 0.125)) * 0.125 <= 0.01;
const parts = (m, ...names) => m.texts.filter((t) => names.includes(t.part));
const words = (m, ...names) => parts(m, ...names).map((t) => t.text);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const round = (v) => Math.round(v * 1000) / 1000;
// Two measurements of one drawing: alike when every number in them is within `by` of its fellow and everything else is equal.
const alike = (a, b, by) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= by
  : a && b && typeof a === "object" && typeof b === "object" ? same(Object.keys(a), Object.keys(b)) && Object.keys(a).every((k) => alike(a[k], b[k], by)) : a === b);
// Every length of a drawing in one list, each divided by `by` (the enlargement it was drawn at).
const lengths = (m, by) => [m.w, m.h, m.qr, ...m.texts.flatMap((t) => [t.box, t.ink, { base: t.base, pt: t.pt }])].flatMap((v) => (typeof v === "number" ? [v] : Object.values(v))).map((v) => v / by);

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL(path.join(__dirname, "tagdraw.html")).href);
  await page.evaluate(inPage);
  await page.evaluate((p) => { window.SHORT = p; }, PIECES[0].piece);

  const inPageLayouts = await page.evaluate(() => (typeof LAYOUTS === "undefined" ? null : LAYOUTS));
  check("LAYOUTS names the two layouts as the plan gives them: id, size, QR dots, both names and the printer entry", same(inPageLayouts, LAYOUTS), inPageLayouts);
  check("the invented pieces are " + PIECES.length + ": 18 brands, 25 mixes of materials, a name of 110 characters, serials of 28, each with a code of its own",
    BRANDS.length === 18 && MIXES.length === 25 && NAME_110.length === 110 && SERIAL_28.length === 28 && WIDE_28.length === 28
    && new Set(PIECES.map((p) => p.piece.tag_code)).size === PIECES.length, { name: NAME_110.length });

  for (const L of LAYOUTS) {
    const id = L.id, dumbbell = id === "dumbbell_56x13";
    const drawn = [];
    for (const p of PIECES) drawn.push(Object.assign({ m: await page.evaluate(([pc, lid]) => measure(pc, lid), [p.piece, id]) }, p));
    const threw = drawn.filter((d) => d.m.threw).map((d) => d.name + ": " + d.m.threw);
    check(id + ": every piece is drawn (" + PIECES.length + " tags)", threw.length === 0, threw.slice(0, 5));
    if (threw.length) continue;
    // each check names the tags it fails for, five at most
    const all = (name, bad) => { const no = drawn.map((d) => [d.name, bad(d.m, d.piece)]).filter(([, b]) => b && (b === true || b.length !== 0)); check(id + ": " + name, no.length === 0, no.slice(0, 5)); };

    all("the node is a div.lbl-tag." + id + " holding text boxes and one svg.qr and nothing else (so not the class tag, which is the kit's chip): no line, no ground, no HTML in a text",
      (m) => !(m.tag === "DIV" && same(m.classes, ["lbl-tag", id]) && m.qrs === 1 && m.others === 0 && m.plain && m.texts.length > 0
        && m.texts.every((t) => t.elements === 0 && t.text !== "" && t.plain)));
    all("the node's box is " + L.w + " x " + L.h + " mm (within 0.05 mm)", (m) => (Math.abs(m.w - L.w) > 0.05 || Math.abs(m.h - L.h) > 0.05) && [round(m.w), round(m.h)]);
    all("every text box lies inside the tag", (m) => m.texts.filter((t) => t.box.x < -T || t.box.y < -T || t.box.x + t.box.w > L.w + T || t.box.y + t.box.h > L.h + T).map((t) => t.text));
    // the lines of the dumbbell stand closer than their boxes are high: there the letters count
    const room = (t) => (dumbbell ? letters(t) : t.box);
    all("no " + (dumbbell ? "line of letters" : "text box") + " overlaps another", (m) => m.texts.flatMap((a, i) => m.texts.slice(i + 1).filter((b) => intersects(room(a), room(b))).map((b) => a.text + " / " + b.text)));
    const foot = dumbbell ? 0.5 : 1.5;   // what is under the QR on the sheet; the dumbbell has 3.5 mm more of white tag there
    all("no text box comes nearer than 1.5 mm to the QR, and the QR lies 1.5 mm inside the sheet, " + foot + " mm at its foot",
      (m) => m.texts.filter((t) => intersects(grown(m.qr, 1.5), t.box)).map((t) => t.text)
        .concat(m.qr.x < 1.5 - T || m.qr.y < 1.5 - T || m.qr.x + m.qr.w > L.w - 1.5 + T || m.qr.y + m.qr.h > L.h - foot + T ? ["the QR itself"] : []));
    all("no text is wider than its box (scrollWidth <= clientWidth), and the letters as laid out lie inside the box on all four sides",
      (m) => m.texts.filter((t) => t.scrollWidth > t.clientWidth || t.ink.x < t.box.x - T || t.ink.x + t.ink.w > t.box.x + t.box.w + T || t.ink.y < t.box.y - T || t.ink.y + t.ink.h > t.box.y + t.box.h + T).map((t) => t.text));
    all("no font is smaller than its floor or larger than its size, and the tag font is used, black, bold where it should be",
      (m) => m.texts.filter((t) => {
        const [least, most] = SIZES[id][t.part] || [Infinity, 0];
        return t.pt < least - 0.001 || t.pt > most + 0.001 || t.family !== FONT || t.colour !== "rgb(0, 0, 0)" || t.weight !== (BOLD.includes(t.part) ? "700" : "400");
      }).map((t) => t.part + " " + round(t.pt) + " pt " + t.weight));
    if (dumbbell) {
      all("every line and the QR lie on the paper of an end, " + SPARE + " mm inside its edge: nothing on the neck or on the curve to it",
        (m) => m.texts.filter((t) => cornersOff(letters(t))).map((t) => t.text).concat(cornersOff(m.qr) ? ["the QR"] : []));
      all("at most five lines stand above the price, which is the bottom line of End 2",
        (m, pc) => { const above = parts(m, "serial", "material", "carats"), price = parts(m, "price")[0]; return above.length > 5 || (pc.price_uzs !== null && !(price && above.every((t) => letters(t).y + letters(t).h <= letters(price).y + T))); });
    }
    all("the QR's left and top are multiples of 0.125 mm and its side is 21 x " + L.qrDots + " x 0.125 = " + 21 * L.qrDots * 0.125 + " mm",
      (m) => !(onGrid(m.qr.x) && onGrid(m.qr.y) && Math.abs(m.qr.w - 21 * L.qrDots * 0.125) <= 0.01 && Math.abs(m.qr.h - 21 * L.qrDots * 0.125) <= 0.01) && [round(m.qr.x), round(m.qr.y), round(m.qr.w), round(m.qr.h)]);
    all("the squares of the SVG, read back, are those of qrMatrix(code) and of segno, and are black",
      (m, pc) => !(m.viewBox === "0 0 21 21" && same(m.squares, m.own) && same(m.squares, SEGNO.get(pc.tag_code)) && same(m.fills, ["rgb(0, 0, 0)"])));
    const NO_PRICE = { text: "No price on file.", vars: {} }, NO_WORD = { text: "No word for the material \"{m}\".", vars: { m: "bronze" } };
    all("a piece without a price gets the note \"No price on file.\", " + (dumbbell ? "a metal key without a word the note that names it" : "a metal key without a word none (this tag has no material line)") + ", and every other piece no note",
      (m, pc) => !same(m.notes, (pc.price_uzs === null ? [NO_PRICE] : []).concat(dumbbell && pc.metal_keys.includes("bronze") ? [NO_WORD] : [])) && (m.notes.length ? m.notes : "no note"));

    // what each tag says, and where
    const short = drawn[0].m, by = (name) => drawn.find((d) => d.name === name).m;
    // [part, left edge, baseline] of every line, in mm; a line centred under the QR is given by its middle
    const places = (m) => m.texts.map((t) => [t.part, round(["code", "barcode"].includes(t.part) && !dumbbell ? t.ink.x + t.ink.w / 2 : t.box.x), round(t.base)]);
    const placed = (m, want) => { const got = places(m); return got.length === want.length && want.every(([part, x, base], i) => got[i][0] === part && Math.abs(got[i][1] - x) <= 0.05 && Math.abs(got[i][2] - base) <= 0.05); };
    if (!dumbbell) {
      check(id + ": the short piece says, in reading order: DELARDI, the brand, the name without the brand, article, serial, size, price in full, the code, the barcode",
        same(short.texts.map((t) => [t.part, t.text]).filter(([p]) => p !== "name"), [["shop", "DELARDI"], ["brand", "Zz Brand"], ["label", "Артикул"], ["article", "ZZ12345"], ["label", "Сер. №"], ["serial", "ZY000000"],
          ["label", "Размер"], ["size", "52"], ["label", "Цена"], ["price", "115 171 875"], ["code", "200000000011"], ["barcode", "6000000000017"]])
        && words(short, "name").join(" ") === "Серьги Aurelle, белое золото, бриллианты", short.texts.map((t) => t.text));
      check(id + ": every line stands where the reference drawing has it (left edge and baseline, to 0.05 mm), the QR at 44 and 10.25 mm, the code 1.5 mm under it",
        placed(short, [["shop", 2.5, 4.6], ["brand", 2.5, 8.2], ["name", 2.5, 11.0], ["label", 2.5, 17.0], ["article", 14, 17.0], ["label", 2.5, 19.6], ["serial", 14, 19.6], ["label", 2.5, 22.2], ["size", 14, 22.2],
          ["label", 2.5, 28.4], ["price", 9.5, 28.8], ["code", 49.25, 23.55], ["barcode", 49.25, 28.4]])
        && placed(by("a 110-character name"), [["shop", 2.5, 4.6], ["brand", 2.5, 8.2], ["name", 2.5, 11.0], ["name", 2.5, 13.3], ["label", 2.5, 17.0], ["article", 14, 17.0], ["label", 2.5, 19.6], ["serial", 14, 19.6],
          ["label", 2.5, 22.2], ["size", 14, 22.2], ["label", 2.5, 28.4], ["price", 9.5, 28.8], ["code", 49.25, 23.55], ["barcode", 49.25, 28.4]])
        && Math.abs(short.qr.x - 44) <= 0.01 && Math.abs(short.qr.y - 10.25) <= 0.01, places(short));
      all("the name stands on two lines at most, without the brand, whole when it fits and its second line ending in \"…\" when it is cut",
        (m, pc) => {
          const lines = words(m, "name"), full = W.nameWithoutBrand(pc.name_ru, pc.brand), cut = lines.length === 2 && lines[1].endsWith("…");
          return lines.length > 2 || (cut ? !(full.startsWith(lines[0] + " ") && full.slice(lines[0].length + 1).startsWith(lines[1].slice(0, -1)) && lines[1].length > 5) : lines.join(" ") !== full) || cut !== (pc.name_ru === NAME_110);
        });
      all("the price is in full, the code stands under the QR in one piece, the brand is as written",
        (m, pc) => !(same(words(m, "price"), pc.price_uzs === null ? [] : [W.priceFull(pc.price_uzs)]) && same(words(m, "code"), [pc.tag_code]) && same(words(m, "brand"), [pc.brand])));
      all("a row is there only for what the piece has: article, serial, size, price, barcode; each with its word before it",
        (m, pc) => {
          const rows = [["Артикул", "article", pc.article], ["Сер. №", "serial", pc.serial], ["Размер", "size", pc.size], ["Цена", "price", pc.price_uzs === null ? null : W.priceFull(pc.price_uzs)]].filter((r) => r[2] !== null);
          return !(same(words(m, "label"), rows.map((r) => r[0])) && rows.every(([, part, value]) => words(m, part).join("") === value) && same(words(m, "barcode"), pc.barcode === null ? [] : [pc.barcode])
            && parts(m, "label").every((l) => { const v = m.texts[m.texts.indexOf(l) + 1]; return v && v.part !== "label" && Math.abs((l.box.y + l.box.h * 0.81) - (v.box.y + v.box.h * 0.81)) <= 0.5 && l.box.x + l.box.w <= v.box.x + T; }));
        });
      const wide = by("a 28-character serial and article of wide letters"), long = by("a 28-character serial without a sign, three golds and carats");
      check(id + ": a serial of 28 characters stands on one line, set smaller; one of wide letters is too wide at 3.8 pt and breaks onto a second line, the article likewise",
        parts(long, "serial").length === 1 && parts(long, "serial")[0].pt < 5.4 && same(words(wide, "serial"), [WIDE_28.slice(0, 14), WIDE_28.slice(14)]) && same(words(wide, "article"), [WIDE_28.slice(0, 14), WIDE_28.slice(14)])
        && parts(wide, "serial", "article").every((t, i, list) => t.pt === list[0].pt) && await page.evaluate(([t, lid]) => laidOut(t, 3.8, true, lid), [WIDE_28, id]) > 28.5,
        [words(long, "serial"), parts(long, "serial").map((t) => round(t.pt)), words(wide, "serial"), words(wide, "article")]);
    } else {
      check(id + ": the short piece says, in reading order: the brand, the code in three groups of four, the serial, the material, the carats, the price in millions",
        same(short.texts.map((t) => [t.part, t.text]), [["brand", "Zz Brand"], ["code", "2000"], ["code", "0000"], ["code", "0011"], ["serial", "ZY000000"], ["material", "Белое золото"],
          ["carats", "0,45 ct"], ["price", "115,17 млн сум"]]), short.texts.map((t) => t.text));
      // places on the tag; and a piece with four lines above its price
      const onTag = (m, want) => placed(m, want.map(([part, x, base]) => [part, x, base + HIGH]));
      const four = drawn.find((d) => parts(d.m, "serial", "material", "carats").length === 4 && parts(d.m, "brand").length === 1 && d.piece.price_uzs !== null);
      check(id + ": every line stands where the reference drawing has it (left edge and baseline, to 0.05 mm): a brand on one line, on two and of one long word, three lines above the price, four and five; the QR at 1.75 and 1.125 mm; on the sheet all of it 3.5 mm lower",
        onTag(short, [["brand", 11.125, 2.85], ["code", 11.125, 5.2], ["code", 11.125, 7.1], ["code", 11.125, 9.0], ["serial", 39, 2.6], ["material", 39, 4.55], ["carats", 39, 6.5], ["price", 39, 9.0]])
        && onTag(by("the brand Stephen Webster"), [["brand", 11.125, 2.5], ["brand", 11.125, 4.1], ["code", 11.125, 5.8], ["code", 11.125, 7.4], ["code", 11.125, 9.0], ["serial", 39, 2.6], ["material", 39, 4.55], ["carats", 39, 6.5], ["price", 39, 9.0]])
        && placed({ texts: parts(by("the brand Chronoswiss"), "brand") }, [["brand", 11.125, 3.4 + HIGH]])
        && onTag(four.m, [["brand", 11.125, 2.85], ["code", 11.125, 5.2], ["code", 11.125, 7.1], ["code", 11.125, 9.0], ...parts(four.m, "serial", "material", "carats").map((t, i) => [t.part, 39, 2.35 + 1.55 * i]), ["price", 39, 9.0]])
        && onTag(by("a 28-character serial, three golds and carats"), [["brand", 11.125, 2.85], ["code", 11.125, 5.2], ["code", 11.125, 7.1], ["code", 11.125, 9.0], ["serial", 39, 2.1], ["serial", 39, 3.35], ["material", 39, 4.6], ["material", 39, 5.85], ["carats", 39, 7.1], ["price", 39, 9.0]])
        && Math.abs(short.qr.x - 1.75) <= 0.01 && Math.abs(short.qr.y - HIGH - 1.125) <= 0.01, places(short));
      all("the code is in three groups of four, the price in millions; carats and material are there only when the piece has them",
        (m, pc) => !(same(words(m, "code"), [pc.tag_code.slice(0, 4), pc.tag_code.slice(4, 8), pc.tag_code.slice(8)]) && same(words(m, "price"), pc.price_uzs === null ? [] : [W.priceMln(pc.price_uzs)])
          && same(words(m, "carats"), pc.carat === null ? [] : [W.caratText(pc.carat)]) && words(m, "material").join(" ") === (W.materialText(pc.metal_keys) || "") && words(m, "material").length <= 2
          && words(m, "brand").join(" ").replace("- ", "-") === pc.brand && words(m, "brand").length <= 2 && words(m, "serial").join("") === pc.serial && words(m, "serial").length <= 2));
      // one line or two is decided by what fits: asked of the browser's own layout here, not of the canvas the page measures with
      const lay = (text, pt, bold) => page.evaluate(([t, s, b, lid]) => laidOut(t, s, b, lid), [text, pt, bold, id]);
      const wrongLines = [];
      for (const d of drawn) {
        const brand = parts(d.m, "brand"), serial = parts(d.m, "serial"), material = parts(d.m, "material"), carats = parts(d.m, "carats");
        // 1 for a text that fits its place on one line, 2 for one that does not, 0 when it is within a hundredth of the place's width (either is right)
        const lines = async (text, pt, bold, place) => { const w = await lay(text, pt, bold); return w <= place * 0.99 ? 1 : w > place ? 2 : 0; };
        const want = { brand: /[ -]/.test(d.piece.brand) ? await lines(d.piece.brand, 3.8, true, 6.575) : 1, serial: await lines(d.piece.serial, 4.6, true, 16.1),
          material: material.length ? await lines(W.materialText(d.piece.metal_keys), serial.length > 1 && carats.length ? 3.8 : 4.5, false, 16.1) : 0 };
        for (const [part, got] of [["brand", brand], ["serial", serial], ["material", material]]) if (want[part] && got.length !== want[part]) wrongLines.push(d.name + ": " + part + " on " + got.length);
        if (serial.length === 2 && serial.some((t) => t.pt > 5.0001 || t.pt !== serial[0].pt)) wrongLines.push(d.name + ": serial at " + serial.map((t) => t.pt));
        if (material.some((t) => /(^| )и$/.test(t.text))) wrongLines.push(d.name + ": a material line ends in \"и\"");
      }
      check(id + ": brand, serial and material stand on two lines only when they do not fit on one (the serial at 4.6 pt, then both lines at 5.0 pt or less)",
        wrongLines.length === 0, wrongLines.slice(0, 5));
      // what stands above the price is only as small as its number of lines asks: up to three at full size, four at 4.1 pt, five at 3.4 pt
      all("up to three lines above the price have the material and the carats at 4.5 pt and the serial at 4.6 pt or more (3.6 pt on two lines), four have 4.1 pt at most and 3.8 pt at least (a serial on two lines 3.6 pt), only five have 3.4 pt",
        (m) => {
          const above = parts(m, "serial", "material", "carats"), n = above.length, pair = parts(m, "serial").length === 2, is = (t, least, most) => t.pt >= least - 0.001 && t.pt <= most + 0.001;
          return above.filter((t) => !(n > 4 ? is(t, 3.4, 3.4) : t.part === "serial" ? is(t, pair ? 3.6 : n > 3 ? 4.1 : 4.6, n > 3 ? 4.1 : pair ? 5 : 5.4)
            : n > 3 ? is(t, t.part === "material" && pair ? 3.8 : 4.1, 4.1) : is(t, 4.5, 4.5))).map((t) => t.part + " " + round(t.pt) + " of " + n);
        });
      const tight = by("a 28-character serial, rose gold and steel, and carats");
      check(id + ": beside a serial on two lines and carats a material that fits one line at 3.8 pt or more stays on it: four lines, not five",
        same(words(tight, "material"), ["Розовое золото и сталь"]) && parts(tight, "serial", "material", "carats").length === 4, tight.texts.map((t) => t.text + " " + round(t.pt)));
      const five = by("a 28-character serial, three golds and carats");
      check(id + ": a 28-character serial with three golds and carats: the serial on two lines, the material on two, the carats, the price, five lines set smaller",
        same(words(five, "serial"), ["000.ZZ.0000.ZZ-", "ZZZ00.00.0000"]) && same(words(five, "material"), ["Белое, жёлтое", "и розовое золото"]) && parts(five, "serial", "material", "carats").every((t) => Math.abs(t.pt - 3.4) < 0.001)
        && same(words(five, "carats"), ["12,35 ct"]) && words(five, "price").length === 1, five.texts.map((t) => t.text + " " + round(t.pt)));
    }

    const early = SIGN_EARLY.map((serial) => drawn.find((d) => d.piece.serial === serial).m);
    check(id + ": a long serial whose only sign stands near its start is on the tag to its last character, without \"…\" and without a note",
      early.every((m, i) => words(m, "serial").join("") === SIGN_EARLY[i] && m.notes.length === 0), early.map((m) => words(m, "serial")));

    const unknown = by(UNKNOWN), unpriced = by("no price");
    check(id + ": a metal key without a word gives " + (dumbbell ? "one note, as tr() takes it," : "no note") + " and no material line",
      same(unknown.notes, dumbbell ? [NO_WORD] : []) && parts(unknown, "material").length === 0, unknown.notes);
    check(id + ": a piece without a price gives one note, as tr() takes it, and no price line",
      same(unpriced.notes, [NO_PRICE]) && parts(unpriced, "price").length === 0 && !words(unpriced, "label").includes("Цена"), unpriced.notes);

    const refused = [];
    for (const [what, code] of [["a wrong check digit", "200000000012"], ["11 digits", "20000000001"], ["no code", null]]) {
      const m = await page.evaluate(([pc, lid]) => measure(pc, lid), [piece({ tag_code: code }), id]);
      if (m.threw !== "not a tag code") refused.push(what + ": " + (m.threw || "drawn"));
    }
    const noLayout = await page.evaluate((pc) => measure(pc, "tag_1x1"), PIECES[0].piece);
    check(id + ": a code that fails its check digit is never drawn: tagNode throws \"not a tag code\"; a layout that does not exist throws too",
      refused.length === 0 && typeof noLayout.threw === "string", refused.concat([noLayout.threw || "drawn"]));

    const html = await page.evaluate(([pc, lid]) => measure(pc, lid), [piece({ tag_code: FIX[0].code, brand: "<b>x</b>", serial: "<i>ZY</i>&amp;", article: "<img src=x>", name_ru: "<u>Кольцо</u> <b>x</b> Aurelle" }), id]);
    check(id + ": a brand of <b>x</b> is shown as those characters, and so are a serial, an article and a name that look like HTML",
      !html.threw && same(words(html, "brand"), ["<b>x</b>"]) && same(words(html, "serial"), ["<i>ZY</i>&amp;"]) && html.texts.every((t) => t.elements === 0)
      && (dumbbell || (same(words(html, "article"), ["<img src=x>"]) && same(words(html, "name"), ["<u>Кольцо</u> Aurelle"]))), html.threw || html.texts.map((t) => t.text));

    // Text that fits nowhere: cut inside its own place, ended with "…", and the preview is told.
    const FAR = "MW".repeat(60);
    const far = await page.evaluate(([pc, lid]) => measure(pc, lid), [piece({ tag_code: FIX[0].code, brand: FAR, serial: FAR, article: FAR, size: FAR }), id]);
    const cutParts = dumbbell ? ["brand", "serial"] : ["brand", "article", "serial", "size"];
    check(id + ": a brand, an article, a serial and a size far too long for the tag are cut in their own places and end in \"…\", nothing overlaps or leaves the tag, and a note names each line that was cut",
      !far.threw && cutParts.every((p) => parts(far, p).length > 0 && parts(far, p).every((t) => t.text.endsWith("…") && FAR.includes(t.text.slice(0, -1)) && t.text.length > 4 && t.scrollWidth <= t.clientWidth && t.ink.x + t.ink.w <= t.box.x + t.box.w + T))
      && far.texts.every((t, i) => t.box.x >= -T && t.box.x + t.box.w <= L.w + T && t.box.y + t.box.h <= L.h + T && !intersects(grown(far.qr, 1.5), t.box) && far.texts.slice(i + 1).every((u) => !intersects(room(t), room(u))))
      && far.notes.length === parts(far, ...cutParts).length && far.notes.every((n) => n.text === "Too long for the tag, cut short: \"{t}\"." && FAR.includes(n.vars.t)),
      far.threw || [far.notes.length, far.texts.map((t) => t.text.length)]);
  }

  const SAMPLE = [PIECES[0], PIECES.find((p) => p.name === "a 28-character serial, three golds and carats"), PIECES.find((p) => p.name === "a 110-character name")];
  // A preview shows the tag enlarged, by zoom or by a transform: everything in it is then as much larger and as much
  // further from the corner, so the preview is the print.
  const unlike = [], plain = new Map();
  for (const L of LAYOUTS) for (const p of SAMPLE) {
    plain.set(L.id + p.name, lengths(await page.evaluate(([pc, lid]) => measure(pc, lid), [p.piece, L.id]), 1));
    for (const how of ["zoom", "transform"]) if (!alike(lengths(await page.evaluate(([pc, lid, h]) => measure(pc, lid, h), [p.piece, L.id, how]), 4), plain.get(L.id + p.name), 0.05)) unlike.push(L.id + ", " + p.name + ", by " + how);
  }
  check("enlarged four times, by zoom and by a transform, six tags have every text box, every letter and the QR four times as large and as far from the corner (to 0.05 mm of the true size)", unlike.length === 0, unlike);

  // The page the tags stand on has the kit's stylesheet and sets its own font, colour and spacing: none of it reaches a tag.
  const before = [], after = [];
  const look = async () => { const out = []; for (const L of LAYOUTS) for (const p of SAMPLE) out.push(await page.evaluate(([pc, lid]) => { const m = measure(pc, lid); delete m.own; return m; }, [p.piece, L.id])); return out; };
  before.push(...await look());
  const kit = pathToFileURL(path.join(ROOT, "ui", "kit.css")).href;
  const chip = await page.evaluate(async (href) => {
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = href;
    await new Promise((res, rej) => { link.onload = res; link.onerror = () => rej(new Error("ui/kit.css did not load")); document.head.appendChild(link); });
    document.body.style.cssText = "text-align: center; letter-spacing: 2px; text-transform: uppercase; font-style: italic; word-spacing: 3px; text-indent: 5px;";
    const span = document.createElement("span");
    span.className = "tag"; span.textContent = "Zz"; document.body.appendChild(span);
    const s = getComputedStyle(span), had = s.borderTopWidth + " " + s.textTransform;
    span.remove();
    return had;
  }, kit);
  after.push(...await look());
  check("with the kit's stylesheet on the page (it is there: its chip .tag has a 1px line and capitals) and a page that centres, spaces and slants its text, six tags are drawn exactly as without",
    chip === "1px uppercase" && before.length === 6 && alike(before, after, 0.001), chip);

  // What the browser paints, read from a picture of the page: five points in every square of the QR, eight times enlarged.
  const big = await (await browser.newContext({ viewport: { width: 400, height: 200 }, deviceScaleFactor: 8 })).newPage();
  big.on("pageerror", (e) => errors.push(e.message));
  await big.goto(pathToFileURL(path.join(__dirname, "tagdraw.html")).href);
  await big.evaluate(inPage);
  const dense = [];
  for (const L of LAYOUTS) for (const p of SAMPLE) {
    if (!alike(lengths(await big.evaluate(([pc, lid]) => measure(pc, lid), [p.piece, L.id]), 1), plain.get(L.id + p.name), 0.05)) dense.push(L.id + ", " + p.name);
  }
  check("on a screen of eight times the pixels six tags measure the same (to 0.05 mm): no line of text moves with the screen's pixels", dense.length === 0, dense);
  for (const [i, L] of LAYOUTS.entries()) {
    const p = PIECES[i + 1].piece;
    const at = await big.evaluate(([pc, lid]) => { document.body.replaceChildren(tagNode(pc, lid).node); const r = document.querySelector("svg.qr").getBoundingClientRect(); return { x: r.left, y: r.top, side: r.width }; }, [p, L.id]);
    const shot = (await big.screenshot()).toString("base64");
    const seen = await big.evaluate(async ([b64, q]) => {
      const img = new Image();
      img.src = "data:image/png;base64," + b64;
      await img.decode();
      const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
      c.width = img.width; c.height = img.height; g.drawImage(img, 0, 0);
      const k = img.width / window.innerWidth, px = g.getImageData(0, 0, c.width, c.height).data;
      const dark = (x, y) => { const at = (Math.floor(y * k) * c.width + Math.floor(x * k)) * 4; return px[at] + px[at + 1] + px[at + 2] < 384; };
      const rows = [];
      let mixed = 0;
      for (let r = 0; r < 21; r++) {
        let row = "";
        for (let col = 0; col < 21; col++) {
          const pts = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].map(([dx, dy]) => dark(q.x + (col + dx) * q.side / 21, q.y + (r + dy) * q.side / 21));
          if (pts.some((v) => v !== pts[0])) mixed++;
          row += pts[0] ? "1" : "0";
        }
        rows.push(row);
      }
      // the clear band around the QR: 1.5 mm out from every side nothing is painted
      const mm = 96 / 25.4;
      let ink = 0;
      for (let x = q.x - 1.45 * mm; x <= q.x + q.side + 1.45 * mm; x += 0.5) for (let y = q.y - 1.45 * mm; y <= q.y + q.side + 1.45 * mm; y += 0.5) {
        if ((x < q.x - 0.05 || x > q.x + q.side + 0.05 || y < q.y - 0.05 || y > q.y + q.side + 0.05) && dark(x, y)) ink++;
      }
      return { rows, mixed, ink, scale: k };
    }, [shot, at]);
    check(L.id + ": in a picture of the page the QR shows segno's squares, each of one colour from corner to corner, and nothing is painted within 1.5 mm of it",
      seen.scale === 8 && same(seen.rows, SEGNO.get(p.tag_code)) && seen.mixed === 0 && seen.ink === 0, { scale: seen.scale, mixed: seen.mixed, ink: seen.ink });
  }

  check("the page raised no error", errors.length === 0, errors.slice(0, 5));
  await browser.close();
  finish();
})().catch((e) => { check("the check ran to its end", false, e.message); finish(); });
