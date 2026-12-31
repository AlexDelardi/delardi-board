/* Delardi Labels — tagdraw.js
   How a tag is drawn, in its two layouts. A tag is printed as it is drawn here, so every length is in mm or pt.
   LAYOUTS                    → the layouts a person can choose: id, size in mm, printer dots per square of the QR, the name
                                in both languages, the printer entry to pick in the print window, and high: how many mm
                                above its place the printer sets this tag (see below; 0 when it sets it right).
   tagNode(piece, layoutId)   → { node, notes } for a piece as the list gives it. node is a div.lbl-tag.<layoutId> of the
                                layout's size holding one div.tbox for every line of text (data-part says which) and one
                                svg.qr. notes is what the preview should tell the person about this tag: a list of
                                { text, vars } with text the English sentence as tr(text, vars) takes it. The sentences:
                                  No price on file.                        (the tag then has no price line)
                                  No word for the material "{m}".          (a key of metal_keys tagwords.js has no word for;
                                                                            only on the dumbbell, which has a material line)
                                  Too long for the tag, cut short: "{t}".  (a line that fits nowhere even at its smallest)
                                It throws Error("not a tag code") for a code that fails tagCodeOk, so such a code is
                                never drawn, and Error("no such layout") for a layout that is not in LAYOUTS.
   Positions are those of the reference drawings (baselines, in mm from the tag's top left corner). Text from data is set
   as text, never as HTML. It stands on qr.js and tagwords.js; the look shared by all tags is css/tags.css.

   What high is for: the printer finds a tag by looking at the middle of the roll. On the dumbbell that is the neck, 3.6 mm
   inside the ends, so every tag is printed that much too high (3.5 mm as measured on 30 Dec 2026, the same on each; the
   driver's own start position changed nothing). So the sheet is drawn that much lower than the tag: a place in a drawing
   below is a place on the tag, tagNode adds high to it, and the preview takes it off again (printing.js). The last 3.5 mm
   of the tag are out of the printer's reach and stay white: nothing of a dumbbell stands lower than 9.5 mm.

   Why every text box and the QR are placed by a transform: a browser stands a line of text on a whole pixel and moves a
   box to whole pixels before it paints, on paper too (a pixel is 0.26 mm, two printer dots). At 4 pt that is a quarter of
   a letter's height, and a QR moved by it leaves the printer's dots. So a line of text is laid out twenty times enlarged
   and brought down to size, the QR is drawn in a square of one inch and brought down to its side, and each is moved to
   its place by the same transform, which the browser carries out as written. */

const LAYOUTS = [
  { id: "tag_58x31", w: 58, h: 31, qrDots: 4, name: { en: "Tag 58 × 31 mm", ru: "Бирка 58 × 31 мм" }, printer: "Godex tags 58x31", high: 0 },
  { id: "dumbbell_56x13", w: 56, h: 13, qrDots: 3, name: { en: "Dumbbell 56 × 13 mm", ru: "Гантель 56 × 13 мм" }, printer: "Godex dumbbell 56x13", high: 3.5 },
];

// The paper of the dumbbell tag in mm from its corner, as measured on the roll of 30 Dec 2026: the ends have their full
// height for 16.2 mm and curve in to a neck 5.8 mm high from 21 mm on. Its left half; the right half mirrors it.
const DUMBBELL = { full: 16.2, neck: 21, edge: 3.6 };

const tagNode = (() => {
  const DOT = 0.125;                                     // one dot of the 203 dpi printer, mm
  const PT = 25.4 / 72;                                  // one point, mm
  const FONT = "Arial, \"Liberation Sans\", sans-serif";   // the tag font; Liberation Sans has Arial's widths
  const LARGE = 20;                                      // text is laid out this many times enlarged (see above)
  // A line of text is 1.13 of its size high (css/tags.css): Arial's own height, 0.905 above the baseline and 0.212 below,
  // and a hair over. So its baseline lies this share of the size under its top.
  const RISE = 0.9115;
  const FLOOR = 3.8;                                     // points: the smallest a text is set, unless its place names another
  const CLEAR = 1.5;                                     // mm kept clear around a QR, but for the dumbbell's top: there the paper ends 1.125 mm over it

  // One canvas measures every width, in mm: at the enlarged size the text is laid out at, so the two agree, and with
  // kerning off as on the tag (css/tags.css). A hundredth of a millimetre of every place is kept free.
  const canvas = document.createElement("canvas").getContext("2d");
  function width(text, pt, bold) {
    canvas.font = (bold ? "bold " : "") + Math.round(pt * LARGE) + "pt " + FONT;
    canvas.fontKerning = "none";
    return canvas.measureText(text).width * 25.4 / 96 / LARGE;
  }
  const fits = (text, w, pt, bold) => width(text, pt, bold) <= w - 0.01;
  // The largest size, from `most` down to `least` in steps of 0.1 pt, at which every line fits the width; `least` when none does.
  function sizeFor(lines, w, most, least, bold) {
    for (let tenths = Math.round(most * 10); tenths > Math.round(least * 10); tenths--) {
      if (lines.every((line) => fits(line, w, tenths / 10, bold))) return tenths / 10;
    }
    return least;
  }
  // The longest beginning of a text that fits with "…" after it; a space or a comma before the "…" goes.
  function cut(text, w, pt, bold) {
    for (let n = text.length - 1; n > 0; n--) {
      const kept = text.slice(0, n).replace(/[\s,.;:]+$/, "") + "…";
      if (fits(kept, w, pt, bold)) return kept;
    }
    return "…";
  }
  const said = (v) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());   // a value as one line of text
  const mm = (v) => Math.round(v * 1000) / 1000 + "mm";

  // ------------------------------------------------------------------------------------------ today's tag, 58 x 31 mm
  // The left column holds the words and ends 1.5 mm before the QR; the QR stands at the right with its 12 digits under it
  // and the Colibri barcode digits at the foot. Reference: tag_58x31() in build_tags_v2.py.
  function tag58x31(piece, put, qr) {
    const LEFT = 2.5, QR_X = 44, QR_Y = 10.25;                 // the QR: 352 and 82 printer dots from the corner
    const COLUMN = QR_X - CLEAR - LEFT, VALUE_X = 14, VALUE_W = QR_X - CLEAR - VALUE_X;
    const side = qr(QR_X, QR_Y);
    put("shop", "DELARDI", { x: LEFT, base: 4.6, w: COLUMN, pt: 8, bold: true });
    const brand = said(piece.brand);
    if (brand) put("brand", brand, { x: LEFT, base: 8.2, w: COLUMN, pt: 6.2, least: FLOOR, bold: true });

    // The name without the brand, at 5 pt: words fill the first line, the rest stands on the second and ends in "…" when
    // it is longer than that.
    const name = nameWithoutBrand(said(piece.name_ru), brand), nameFits = (text) => fits(text, COLUMN, 5, false);
    let first = name, second = "";
    if (!nameFits(name)) {
      const words = name.split(" ");
      let n = 1;
      while (n < words.length && nameFits(words.slice(0, n + 1).join(" "))) n++;
      first = words.slice(0, n).join(" ");
      second = words.slice(n).join(" ");
      if (!nameFits(second)) second = cut(second, COLUMN, 5, false);
    }
    if (first) put("name", first, { x: LEFT, base: 11.0, w: COLUMN, pt: 5 });
    if (second) put("name", second, { x: LEFT, base: 13.3, w: COLUMN, pt: 5 });

    // A row for what the piece has: the word at the left, the value in bold at 14 mm. A value too wide is set smaller; an
    // article or serial too wide even at the smallest size goes on two lines, at the largest size both then fit.
    const rows = [["Артикул", "article", said(piece.article)], ["Сер. №", "serial", said(piece.serial)], ["Размер", "size", said(piece.size)]]
      .filter(([, , value]) => value)
      .map(([word, part, value]) => {
        const lines = part === "size" || fits(value, VALUE_W, FLOOR, true) ? [value] : splitSerial(value);
        return { word, part, lines, pt: sizeFor(lines, VALUE_W, 5.4, FLOOR, true) };
      });
    // Rows are 2.6 mm apart from the baseline at 17 mm, the second line of a value 2.2 mm under its first. Five lines (two
    // values on two lines and a size) only find room above the price when they begin higher and stand closer.
    const many = rows.reduce((n, row) => n + row.lines.length, 0) > 4, step = many ? 2.3 : 2.6;
    let base = many ? 16.2 : 17.0;
    for (const row of rows) {
      put("label", row.word, { x: LEFT, base, w: 11, pt: 5 });
      row.lines.forEach((line, i) => put(row.part, line, { x: VALUE_X, base: base + 2.2 * i, w: VALUE_W, pt: row.pt, bold: true }));
      base += 2.2 * (row.lines.length - 1) + step;
    }

    const price = priceFull(piece.price_uzs);
    if (price) {
      put("label", "Цена", { x: LEFT, base: 28.4, w: 6.5, pt: 5 });
      put("price", price, { x: 9.5, base: 28.8, w: QR_X - CLEAR - 9.5, pt: 9, least: FLOOR, bold: true });
    }

    // Under the QR, centred on it: the code 1.5 mm below (the reference has it 0.4 mm nearer, inside the clear band), the
    // barcode digits on the line of the price.
    const under = { x: QR_X - 1, w: side + 2, mid: true };
    put("code", piece.tag_code, Object.assign({ base: 23.55, pt: 4 }, under));
    const barcode = said(piece.barcode);
    if (barcode) put("barcode", barcode, Object.assign({ base: 28.4, pt: FLOOR }, under));
  }

  // ------------------------------------------------------------------------------------- the dumbbell tag, 56 x 13 mm
  // Two ends and a thin neck between them, on which nothing is drawn (DUMBBELL, measured on the roll of 30 Dec 2026). An end
  // has its full height for 16.2 mm only and then curves in to the neck, so a line near the top or the foot of the tag is
  // shorter than one at mid height. End 1: the QR, beside it the brand and the code in three groups of four. End 2: serial,
  // material, carats when the piece has them, and the price in millions on the bottom line.
  function dumbbell56x13(piece, put, qr, note) {
    const QR_X = 1.75, QR_Y = 1.125;                           // the QR: 14 and 9 printer dots from the corner
    const x1 = QR_X + qr(QR_X, QR_Y) + CLEAR, HIGH = 17.7 - x1, LOW = 18.25 - x1, MID = 19 - x1;   // the room of a line: the lower it stands on the curve, the more
    // The brand on one line from 4.2 pt down to 3.8 pt; one that does not fit even then stands on two, of which the second
    // has more room; a single long word (Chronoswiss) stands lower, where there is more room too, and goes down to 3.2 pt.
    const brand = said(piece.brand);
    const brandLines = !brand ? [] : fits(brand, HIGH, FLOOR, true) ? [brand] : splitBrand(brand), two = brandLines.length === 2, long = !two && !fits(brand, HIGH, FLOOR, true);
    const brandPt = two ? Math.min(sizeFor([brandLines[0]], HIGH, 4.2, 3.2, true), sizeFor([brandLines[1]], MID, 4.2, 3.2, true))
      : sizeFor(brandLines, long ? LOW : HIGH, 4.2, 3.2, true);
    brandLines.forEach((line, i) => put("brand", line, { x: x1, base: two ? 2.5 + 1.6 * i : long ? 3.4 : 2.85, w: i ? MID : long ? LOW : HIGH, pt: brandPt, bold: true }));
    codeGroups(piece.tag_code).forEach((group, i) => put("code", group, { x: x1, base: two ? 5.8 + 1.6 * i : 5.2 + 1.9 * i, w: HIGH, pt: 4.6 }));

    const x2 = 39, w2 = 16.1;
    // The serial on one line from 5.4 pt down to 4.6 pt; one that does not fit even then stands on two lines, at 5.0 pt down
    // to 3.6 pt; what is too wide even then is cut, with a note.
    const serial = said(piece.serial);
    let serialLines = serial ? [serial] : [], serialPt = sizeFor(serialLines, w2, 5.4, 4.6, true);
    if (serial && !fits(serial, w2, serialPt, true)) {
      serialLines = splitSerial(serial);
      serialPt = sizeFor(serialLines, w2, 5.0, 3.6, true);
    }
    // The material at 4.5 pt on one line or two (no line when a key has no word: a note says so). Beside a serial on two
    // lines and carats it stays on one down to 3.8 pt: a fifth line would make all of them smaller still.
    for (const key of piece.metal_keys || []) if (materialText([key]) === null) note("No word for the material \"{m}\".", { m: key });
    const carats = caratText(piece.carat), lines = (pt) => materialLines(piece.metal_keys || [], (text) => fits(text, w2, pt, false)) || [];
    const small = serialLines.length > 1 && carats ? lines(FLOOR) : [], material = small.length === 1 ? small : lines(4.5);
    // The lines above the price: up to three 1.95 mm apart at their full size, four 1.55 mm apart at 4.1 pt or less, five (a
    // long serial, two lines of material and carats) 1.25 mm apart at 3.4 pt.
    const count = serialLines.length + material.length + (carats ? 1 : 0);
    const [from, step, most] = count > 4 ? [2.1, 1.25, 3.4] : count > 3 ? [2.35, 1.55, 4.1] : [2.6, 1.95, 4.5], least = Math.min(most, FLOOR);
    const materialPt = sizeFor(material, w2, most, least, false);
    const above = serialLines.map((line) => ["serial", line, { pt: count > 3 ? Math.min(serialPt, most) : serialPt, bold: true }])
      .concat(material.map((line) => ["material", line, { pt: materialPt }]))
      .concat(carats ? [["carats", carats, { pt: most, least }]] : []);
    above.forEach(([part, text, size], i) => put(part, text, Object.assign({ x: x2, base: from + step * i, w: w2 }, size)));
    const price = priceMln(piece.price_uzs);
    if (price) put("price", price, { x: x2, base: 9.0, w: w2, pt: 5.6, least: FLOOR, bold: true });
  }

  const DRAW = { tag_58x31: tag58x31, dumbbell_56x13: dumbbell56x13 };

  return function tagNode(piece, layoutId) {
    const layout = LAYOUTS.find((l) => l.id === layoutId);
    if (!layout) throw new Error("no such layout");
    const squares = qrMatrix(piece.tag_code);   // throws for what is not a tag code: such a code is never drawn
    const node = document.createElement("div"), notes = [];
    node.className = "lbl-tag " + layout.id;
    Object.assign(node.style, { width: layout.w + "mm", height: layout.h + "mm", fontFamily: FONT });
    const note = (text, vars) => { notes.push({ text, vars }); };
    if (!priceFull(piece.price_uzs)) note("No price on file.", {});

    // One line of text in its place: `at` gives the left edge (x), the baseline (base) and the width (w) in mm, the size in
    // points (pt), the smallest size it may be set at to fit (least, when it may shrink), bold, and mid for a line centred
    // in its place. A text that does not fit even at its smallest is cut, and a note says so.
    function put(part, text, at) {
      const pt = sizeFor([text], at.w, at.pt, at.least || at.pt, at.bold), box = document.createElement("div");
      let shown = text;
      if (!fits(text, at.w, pt, at.bold)) {
        shown = cut(text, at.w, pt, at.bold);
        note("Too long for the tag, cut short: \"{t}\".", { t: text });
      }
      box.className = "tbox";
      box.dataset.part = part;
      box.textContent = shown;
      Object.assign(box.style, { width: mm(at.w * LARGE), fontSize: Math.round(pt * LARGE) + "pt",
        transform: "translate(" + mm(at.x) + ", " + mm(layout.high + at.base - RISE * pt * PT) + ") scale(" + 1 / LARGE + ")" });
      if (at.bold) box.style.fontWeight = "700";
      if (at.mid) box.style.textAlign = "center";
      node.appendChild(box);
    }
    // The QR with its top left corner at x, y (mm; both whole printer dots, as high is): one path of the dark squares, row by row, in
    // a grid of 21 x 21. The SVG is one inch square (css/tags.css) and is brought to the QR's side: 21 squares of the
    // layout's dots each. Gives that side back, in mm.
    function qr(x, y) {
      const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
      const side = squares.length * layout.qrDots * DOT;
      let d = "";
      squares.forEach((row, r) => { for (const run of row.matchAll(/1+/g)) d += "M" + run.index + " " + r + "h" + run[0].length + "v1h-" + run[0].length + "z"; });
      path.setAttribute("d", d);
      svg.setAttribute("class", "qr");
      svg.setAttribute("viewBox", "0 0 " + squares.length + " " + squares.length);
      svg.style.transform = "translate(" + mm(x) + ", " + mm(layout.high + y) + ") scale(" + side / 25.4 + ")";
      svg.appendChild(path);
      node.appendChild(svg);
      return side;
    }
    DRAW[layout.id](piece, put, qr, note);
    return { node, notes };
  };
})();
