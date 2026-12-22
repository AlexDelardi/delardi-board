/* ===========================================================================
   The selection as a PDF file (9 Dec 2026)
   The sheet of the selection, drawn here and written out as a real PDF, so it
   can go to the device's share sheet (Telegram, Files) or to the downloads.
   Printing could not do this on the boutique's iPads: Safari ignores a print
   call that does not come straight from the tap, and the sheet has to wait for
   its pictures first.

   No library and nothing loaded from outside. Each page is drawn on an A4
   canvas at about 150 dpi, kept as a JPEG, and the file is one such picture a
   page. So the text in it cannot be selected; what was drawn is returned
   beside the file as a plain list (the panel keeps it, the checks read it).

   It says what the printed sheet says (buildPrintSheet in selection.js), in
   the same order. The look is the guideline's: a white page, navy and its
   tints, titles in the serif and never bold, square corners, no shadows.
   ========================================================================= */
const PDF_PT = { w: 595, h: 842 };              // A4 upright, in points: the page the file declares
const PDF_PX = { w: 1240, h: 1754 };            // the same page at about 150 dots to the inch
const PDF_INK = "#001A4A", PDF_SLATE = "#5B6478", PDF_MIST = "#D3DCE9", PDF_CARD = "#EEF1F7";

// The page's own pictures (the wordmark, the monogram, the brand logos): data URLs and files beside the page,
// so drawing them never closes the canvas to reading. One that did not load is asked for again next time.
const PDF_OWN = {};
function pdfOwn(src) {
  if (!src) return Promise.resolve(null);
  return PDF_OWN[src] || (PDF_OWN[src] = new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img.naturalWidth ? img : null);
    img.onerror = () => done(null);
    img.src = src;
  }).then((img) => { if (!img) delete PDF_OWN[src]; return img; }));
}
// A photo comes from the catalogue's storage, another address than the page's. Drawn from an <img> it would close the
// canvas to reading (no file could be made), so its bytes are fetched and decoded here instead. A picture made from an
// object URL is not allowed by the page's own policy (img-src), hence createImageBitmap.
async function pdfPhoto(url, signal) {
  // "no-store": the page has already shown this photo in an <img>, and a browser may hand that kept answer (asked
  // without an origin) back to a fetch that needs one; asking afresh avoids it.
  const res = await fetch(url, { mode: "cors", credentials: "omit", cache: "no-store", signal });
  if (!res.ok) return null;
  const blob = await res.blob();
  if (typeof createImageBitmap === "function") { try { return await createImageBitmap(blob); } catch (e) { /* the other way below */ } }
  // Where createImageBitmap is missing or refuses the file: the bytes as a data: address, which the policy allows
  // and which leaves the canvas readable.
  const data = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => done(null); r.readAsDataURL(blob); });
  if (!data) return null;
  return new Promise((done) => { const img = new Image(); img.onload = () => done(img.naturalWidth ? img : null); img.onerror = () => done(null); img.src = data; });
}
// Every photo fetched, or given up on after a few seconds: a slow or missing one gives way to the monogram.
// `pics` (address → picture, or null) is the panel's: typing a name must not fetch the photos again.
async function pdfPhotos(urls, pics, signal, limit = 6000) {
  const need = [...new Set(urls)].filter((u) => !pics.has(u));
  if (!need.length) return;
  const ac = new AbortController(), stop = () => ac.abort();
  if (signal) signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, limit);
  await Promise.all(need.map(async (u) => {
    let pic = null, known = true;
    // a photo that was too slow or did not get through this time may come the next: only an answer is written down
    try { pic = await pdfPhoto(u, ac.signal); } catch (e) { pic = null; known = false; }
    // a panel closed half-way says nothing about the photo either, and a picture that came too late is given back
    if (signal && signal.aborted) { if (pic && pic.close) pic.close(); return; }
    if (known) pics.set(u, pic);
  }));
  clearTimeout(timer);
  if (signal) signal.removeEventListener("abort", stop);
}

// What goes where: every part of the sheet as a block with a height and a way to draw itself, then the blocks dealt
// onto pages. A block is never cut in two, so a piece is never split across pages.
function pdfLayout(c, good, opts, art) {
  const css = getComputedStyle(document.documentElement);
  const SANS = css.getPropertyValue("--sans").trim() || "Arial, sans-serif", SERIF = css.getPropertyValue("--serif").trim() || "Georgia, serif";
  const sans = (size, weight) => (weight || 400) + " " + size + "px " + SANS;
  const serif = (size) => "400 " + size + "px " + SERIF;          // titles are never bold
  const X0 = 40, X1 = 555, W = X1 - X0, TOP = 36, BOTTOM = 806, BOX = 78;
  const said = [];
  const say = (s) => { said.push(s); return s; };
  // everything is measured and drawn in points; the canvas is scaled once
  const scale = (ctx) => ctx.setTransform(PDF_PX.w / PDF_PT.w, 0, 0, PDF_PX.h / PDF_PT.h, 0, 0);
  const spaced = (ctx, sp) => { if ("letterSpacing" in ctx) ctx.letterSpacing = (sp || 0) + "px"; };
  scale(c);
  const width = (s, font, sp) => { c.font = font; spaced(c, sp); const w = c.measureText(s).width; spaced(c, 0); return w; };
  // one line, cut with an ellipsis when it is too long
  const fit = (s, font, max, sp) => {
    s = String(s);
    if (width(s, font, sp) <= max) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (width(s.slice(0, mid).trimEnd() + "…", font, sp) <= max) lo = mid; else hi = mid - 1; }
    return s.slice(0, lo).trimEnd() + "…";
  };
  // up to `rows` lines broken at spaces; what is left over is cut with an ellipsis
  const wrap = (s, font, max, rows) => {
    const words = String(s).split(/\s+/).filter(Boolean), out = [];
    let cur = "";
    for (let i = 0; i < words.length; i++) {
      const t = cur ? cur + " " + words[i] : words[i];
      if (!cur || width(t, font) <= max) { cur = t; continue; }
      if (out.length === rows - 1) { cur = cur + " " + words.slice(i).join(" "); break; }
      out.push(cur); cur = words[i];
    }
    if (cur) out.push(cur);
    return out.map((l) => fit(l, font, max));
  };
  const T = (ctx, s, x, y, font, color, align, sp) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || "left"; spaced(ctx, sp); ctx.fillText(s, x, y); spaced(ctx, 0); };
  const base = (top, lh, size) => top + lh / 2 + size * 0.35;   // the baseline of a line of text in its line box
  const rule = (ctx, y, h, color) => { ctx.fillStyle = color; ctx.fillRect(X0, y, W, h); };
  const blocks = [];

  // the head: the Delardi mark, the boutique
  const where = [BOUTIQUE.name, BOUTIQUE.address[LANG === "ru" ? 1 : 0], BOUTIQUE.web + " · Telegram " + BOUTIQUE.telegram].map((s) => say(fit(s, sans(8.5, 600), 260)));
  if (!art.mark) say("DELARDI");
  blocks.push({ h: 45.2, draw: (ctx, y) => {
    if (art.mark) { const mw = Math.min(240, 34 * art.mark.naturalWidth / art.mark.naturalHeight); ctx.drawImage(art.mark, X0, y, mw, mw * art.mark.naturalHeight / art.mark.naturalWidth); }
    else T(ctx, "DELARDI", X0, y + 26, serif(24), PDF_INK, "left", 3);
    where.forEach((s, i) => T(ctx, s, X1, base(y - 2 + i * 12.75, 12.75, 8.5), sans(8.5, i ? 400 : 600), i ? PDF_SLATE : PDF_INK, "right", i ? 0 : 0.3));
    rule(ctx, y + 44, 1.2, PDF_INK);
  } });

  // the title, who it is for (a default when no name was typed) and the day
  const title = say(fit(tr("A selection for you"), serif(20), W * 0.6)), date = say(today());
  const dateW = width(date, sans(9.5));
  const who = say(fit(tr("Prepared for") + ": " + (opts.who || tr("Delardi client")), sans(9.5), Math.max(90, W - width(title, serif(20)) - 20 - dateW - 14)));
  blocks.push({ h: 48, draw: (ctx, y) => {
    T(ctx, title, X0, base(y + 16, 24, 20), serif(20), PDF_INK);
    T(ctx, date, X1, base(y + 16, 24, 9.5) + 2, sans(9.5), PDF_SLATE, "right");
    T(ctx, who, X1 - dateW - 14, base(y + 16, 24, 9.5) + 2, sans(9.5), PDF_INK, "right");
  } });

  // the pieces
  let photos = 0;
  good.forEach((L, i) => {
    const no = say(String(i + 1));
    const d = opts.prices ? discOf(L) : 0;
    const SIDE = 215;                                            // a price never takes more of the line than this
    // a price is never cut short: a long one ("… (recommended price)" in Russian) takes a second line, from its bracket
    const whole = opts.prices ? (d ? selNetPrice(L) : selPrice(L, true)) : "", cut = whole.indexOf(" (");
    const price = !opts.prices ? [] : cut > 0 && width(whole, sans(11.5, 600)) > SIDE ? [whole.slice(0, cut), whole.slice(cut + 1)].map((s) => fit(s, sans(11.5, 600), SIDE)) : wrap(whole, sans(11.5, 600), SIDE, 2);
    if (price.length) say(price.join(" "));
    const pct = d ? say("−" + pctText(d)) : null, pctW = d ? width(" " + pct, sans(9, 600)) : 0;
    const was = d ? say(fit(selPrice(L, true), sans(9), SIDE - pctW)) : null, wasW = d ? width(was, sans(9)) : 0;
    const sideW = Math.max(width(no, sans(8.5)), ...price.map((s) => width(s, sans(11.5, 600))), wasW + pctW);
    const x = X0 + BOX + 14, mw = X1 - x - sideW - 14;
    const rows = [];
    // a text over two lines is written down once, as it reads
    const para = (ls, font, color, lh, size, sp) => { if (!ls.length) return; say(ls.join(" ")); for (const s of ls) rows.push({ s, font, color, lh, size, sp }); };
    para([fit(String(L.brand || "").toUpperCase(), sans(8, 600), mw, 1)], sans(8, 600), PDF_SLATE, 11.5, 8, 1);
    para(wrap(L.title || "", serif(13.5), mw, 2), serif(13.5), PDF_INK, 17, 13.5);
    if (L.kind) para([fit(L.kind, sans(9.5), mw)], sans(9.5), PDF_SLATE, 13.8, 9.5);
    para(wrap([L.material, L.stones, L.size ? L.sizeLabel + " " + L.size : null].filter(Boolean).join(" · "), sans(9.5), mw, 2), sans(9.5), PDF_INK, 13.8, 9.5);
    // the reference, and beside it the mark of a design that is made to order, or on request (held)
    const mark = sheetMark(L) ? say(sheetMark(L).toUpperCase()) : null, markW = mark ? width(mark, sans(7.5, 600), 0.3) + 10 : 0;
    const ref = say(fit(tr("Ref.") + " " + L.ref, sans(8.5), mw - (mark ? markW + 8 : 0)));
    const refW = width(ref, sans(8.5));
    const th = rows.reduce((a, r) => a + r.lh, 0) + 13.5;
    const H = Math.max(BOX, th) + 16;
    const pic = art.pics.get(art.urlOf(L)) || null;
    if (pic) photos++;
    blocks.push({ h: H, draw: (ctx, y, plain) => {
      const py = y + (H - BOX) / 2, shown = plain ? null : pic;
      if (shown) {
        const k = Math.min(BOX / shown.width, BOX / shown.height), pw = shown.width * k, ph = shown.height * k;
        ctx.drawImage(shown, X0 + (BOX - pw) / 2, py + (BOX - ph) / 2, pw, ph);
      } else {
        // no photo, or one that did not come: the monogram on the card tint
        ctx.fillStyle = PDF_CARD; ctx.fillRect(X0, py, BOX, BOX);
        if (art.mono) { const mh = 26 * art.mono.naturalHeight / art.mono.naturalWidth; ctx.globalAlpha = 0.3; ctx.drawImage(art.mono, X0 + (BOX - 26) / 2, py + (BOX - mh) / 2, 26, mh); ctx.globalAlpha = 1; }
      }
      let ty = y + (H - th) / 2;
      for (const r of rows) { T(ctx, r.s, x, base(ty, r.lh, r.size), r.font, r.color, "left", r.sp); ty += r.lh; }
      T(ctx, ref, x, base(ty + 1, 12.5, 8.5), sans(8.5), PDF_SLATE);
      if (mark) {
        ctx.strokeStyle = PDF_INK; ctx.lineWidth = 0.6; ctx.strokeRect(x + refW + 8, ty + 1.5, markW, 11.5);
        T(ctx, mark, x + refW + 13, base(ty + 1.5, 11.5, 7.5), sans(7.5, 600), PDF_INK, "left", 0.3);
      }
      T(ctx, no, X1, y + 8 + 8, sans(8.5), PDF_SLATE, "right");
      price.forEach((s, j) => T(ctx, s, X1, y + H - 11 - (price.length - 1 - j) * 15, sans(11.5, 600), PDF_INK, "right"));
      if (was) {
        // the list price struck through, then the percentage taken off
        const wy = y + H - 12 - price.length * 15;
        T(ctx, pct, X1, wy, sans(9, 600), PDF_INK, "right");
        T(ctx, was, X1 - pctW, wy, sans(9), PDF_SLATE, "right");
        ctx.fillStyle = PDF_SLATE; ctx.fillRect(X1 - pctW - wasW, wy - 3.2, wasW, 0.6);
      }
      rule(ctx, y + H - 0.6, 0.6, PDF_MIST);
    } });
  });

  // the totals: with a discount the total always shows, then the discount and what is left, even for a single piece
  const tot = selTotal(good), disc = opts.prices && tot.off > 0;
  const sums = [];
  const sum = (label, value, pad, font, color) => sums.push({ label: say(label), value: say(value), pad, font, color });
  if (opts.prices && tot.n && (tot.n > 1 || disc)) sum(tr(tot.from ? "Total, from" : "Total"), fmtAmt(tot.sum), 10, disc ? sans(11.5, 600) : serif(15), PDF_INK);
  if (opts.prices && tot.n && disc) {
    sum(tr("Discount"), "− " + fmtAmt(tot.off), 4, sans(11.5), PDF_SLATE);
    sum(tr(tot.from ? "With the discount, from" : "With the discount"), fmtAmt(tot.net), 6, serif(15), PDF_INK);
  }
  if (sums.length) blocks.push({ h: sums.reduce((a, s) => a + s.pad + 17, 0), draw: (ctx, y) => {
    for (const s of sums) {
      y += s.pad;
      T(ctx, s.value, X1, y + 13.5, s.font, s.color, "right");
      T(ctx, s.label, X1 - width(s.value, s.font) - 12, y + 13.5, sans(10), s.color, "right");
      y += 17;
    }
  } });

  // the foot: the brands' logos (a brand without one by name), who prepared it, the small print
  const brands = [...new Set(good.map((L) => L.brand))];
  const marks = [];
  let lx = 0, lrow = 0;
  brands.forEach((b, i) => {
    const img = art.logos[i];
    // a logo is sized by its shape, as on the printed sheet (logoBox)
    const box = img ? logoBox(img.naturalWidth / img.naturalHeight) : { w: Math.min(W, width(b, serif(10))), h: 12 };
    const name = fit(b, serif(10), Math.max(box.w, 30));
    if (!img) say(name);
    if (lx && lx + box.w > W) { lx = 0; lrow++; }
    marks.push({ img, name, x: lx, row: lrow, w: box.w, h: box.h });
    lx += box.w + 20;
  });
  const logosH = marks.length ? 10 + (lrow + 1) * 20 + lrow * 8 + 10 : 0;
  const small = [];
  const fine = (s, size, weight, color) => {
    const ls = wrap(s, sans(size, weight), W, 3);
    if (!ls.length) return;
    say(ls.join(" "));
    for (const l of ls) small.push({ s: l, size, font: sans(size, weight), color, lh: size * 1.45 });
    small[small.length - 1].gap = 3;
  };
  if (S.session && S.session.name) fine(tr("Prepared by {who}", { who: S.session.name }), 9, 400, PDF_INK);
  if (opts.prices) fine(tr(disc ? "Prices and the discount are indicative only and are confirmed at the boutique." : "Prices are indicative only and are confirmed at the boutique."), 9, 600, PDF_INK);
  if (opts.prices) fine(tr("Prices in so'm, VAT included, as on {date}. Pieces are single items and may be sold in the meantime.", { date: today() }), 8, 400, PDF_SLATE);
  if (good.some((L) => L.state === "order")) fine(tr("Items marked To order are made to order and are not in the boutique."), 8, 600, PDF_INK);
  const smallH = small.length ? 8 + small.reduce((a, l) => a + l.lh + (l.gap || 0), 0) : 0;
  if (logosH || smallH) blocks.push({ h: 18 + logosH + smallH, draw: (ctx, y, plain) => {
    y += 18;
    if (logosH) {
      rule(ctx, y, 0.6, PDF_MIST);
      for (const m of marks) {
        const top = y + 10 + m.row * 28;
        if (m.img && !plain) ctx.drawImage(m.img, X0 + m.x, top + (20 - m.h) / 2, m.w, m.h);
        else T(ctx, m.name, X0 + m.x, base(top, 20, 10), serif(10), PDF_INK);
      }
      y += logosH;
    }
    if (smallH) {
      rule(ctx, y, 0.6, PDF_MIST);
      y += 8;
      for (const l of small) { T(ctx, l.s, X0, base(y, l.lh, l.size), l.font, l.color); y += l.lh + (l.gap || 0); }
    }
  } });

  // onto pages: a block that does not fit what is left of a page starts the next one
  const pages = [[]];
  let y = TOP;
  for (const b of blocks) {
    if (y + b.h > BOTTOM && pages[pages.length - 1].length) { pages.push([]); y = TOP; }
    pages[pages.length - 1].push({ y, b });
    y += b.h;
  }
  const N = pages.length;
  if (N > 1) for (let i = 0; i < N; i++) say((i + 1) + " / " + N);
  const draw = (ctx, i, plain) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, PDF_PX.w, PDF_PX.h);
    scale(ctx);
    ctx.imageSmoothingQuality = "high"; ctx.textBaseline = "alphabetic";
    for (const p of pages[i]) p.b.draw(ctx, p.y, plain);
    if (N > 1) T(ctx, (i + 1) + " / " + N, PDF_PT.w / 2, PDF_PT.h - 20, sans(8), PDF_SLATE, "center");
  };
  return { pages: N, text: said, photos, draw };
}

const pdfCanvas = () => { const cv = document.createElement("canvas"); cv.width = PDF_PX.w; cv.height = PDF_PX.h; return cv; };
// toBlob refuses (throws) on a canvas that a foreign picture has closed to reading, and may hand back nothing.
const pdfJpeg = (cv) => new Promise((done, fail) => {
  try { cv.toBlob((b) => (b ? done(b) : fail(new Error("The page could not be turned into a picture."))), "image/jpeg", 0.85); } catch (e) { fail(e); }
});

// A PDF 1.4 written by hand: the catalog, the page tree, the file's details, then three objects a page (the page, its
// one drawing instruction, its JPEG as it is: /DCTDecode is JPEG, so nothing is re-encoded). Every string below is
// plain ASCII, so a character is a byte and the offsets of the cross-reference table can be counted as they go.
function pdfFile(jpegs) {
  const parts = [], at = [];
  let size = 0;
  const put = (x) => { parts.push(x); size += typeof x === "string" ? x.length : x.size !== undefined ? x.size : x.length; };
  const obj = (n, dict, stream) => {
    at[n] = size;
    put(n + " 0 obj\n" + dict + "\n");
    if (stream !== undefined) { put("stream\n"); put(stream); put("\nendstream\n"); }
    put("endobj\n");
  };
  put("%PDF-1.4\n");
  put(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));     // a comment of high bytes: tells a reader the file is binary
  const two = (n) => String(n).padStart(2, "0"), d = new Date();
  const made = "D:" + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds());
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Count " + jpegs.length + " /Kids [" + jpegs.map((_, i) => (4 + i * 3) + " 0 R").join(" ") + "] >>");
  obj(3, "<< /Title (Delardi selection) /Producer (Delardi Catalogue) /CreationDate (" + made + ") >>");
  jpegs.forEach((jpeg, i) => {
    const n = 4 + i * 3;
    const fill = "q " + PDF_PT.w + " 0 0 " + PDF_PT.h + " 0 0 cm /Im0 Do Q";   // the picture stretched over the whole page
    obj(n, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PDF_PT.w + " " + PDF_PT.h + "] /Resources << /XObject << /Im0 " + (n + 2) + " 0 R >> >> /Contents " + (n + 1) + " 0 R >>");
    obj(n + 1, "<< /Length " + fill.length + " >>", fill);
    obj(n + 2, "<< /Type /XObject /Subtype /Image /Width " + PDF_PX.w + " /Height " + PDF_PX.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpeg.size + " >>", jpeg);
  });
  const xref = size, count = 4 + jpegs.length * 3;
  // each line of the table is exactly 20 bytes
  let table = "xref\n0 " + count + "\n0000000000 65535 f \n";
  for (let n = 1; n < count; n++) table += String(at[n]).padStart(10, "0") + " 00000 n \n";
  put(table);
  put("trailer\n<< /Size " + count + " /Root 1 0 R /Info 3 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(parts, { type: "application/pdf" });
}

// The sheet of these lines as a PDF: { blob, text (what was drawn), pages, photos (how many pieces got their photo) }.
// env.signal stops it (the panel was closed, or its options changed); env.pics keeps the photos between two makings.
async function pdfSheet(lines, opts, env) {
  const signal = env && env.signal, pics = (env && env.pics) || new Map();
  const live = () => { if (signal && signal.aborted) throw new DOMException("The sheet is no longer wanted.", "AbortError"); };
  const good = lines.filter((L) => !L.error && !L.loading);
  // the small photo is plenty for its 78-point box, and comes quicker over the boutique's Wi-Fi
  const urlOf = (L) => L.photo || L.photoBig || null;
  const brands = [...new Set(good.map((L) => L.brand))];
  const [mark, mono, logos] = await Promise.all([pdfOwn(WORDMARK_NAVY), pdfOwn(MONO_NAVY), Promise.all(brands.map((b) => pdfOwn(brandLogo(b)))),
    pdfPhotos(good.map(urlOf).filter(Boolean), pics, signal)]);
  live();
  let cv = pdfCanvas();
  const jpegs = [];
  let plan, plain = false;
  // an iPad keeps little room for canvases: each one is given back, also when the making stops half-way
  const free = () => { cv.width = cv.height = 0; };
  try {
    const c = cv.getContext("2d");
    if (!c) throw new Error("This browser cannot draw the sheet.");
    plan = pdfLayout(c, good, opts, { mark, mono, logos, pics, urlOf });
    for (let i = 0; i < plan.pages; i++) {
      let jpeg;
      try { plan.draw(cv.getContext("2d"), i, false); jpeg = await pdfJpeg(cv); }
      catch (e) {
        // Should a picture close the canvas to reading after all, the page is drawn again on a fresh canvas with
        // monograms and brand names only, rather than no file at all.
        free(); cv = pdfCanvas(); plain = true;
        plan.draw(cv.getContext("2d"), i, true); jpeg = await pdfJpeg(cv);
      }
      live();
      jpegs.push(jpeg);
    }
  } finally { free(); }
  return { blob: pdfFile(jpegs), text: plan.text, pages: plan.pages, photos: plain ? 0 : plan.photos };
}
