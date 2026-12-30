// A reader for the PDFs Chromium makes of a page (page.pdf()), for the checks of what goes on paper: qa/v4-print.cjs (the tag
// sheets of Labels) and the Labels page's own suite (labels/src/qa/printing.js). One reader for both; nothing else reads a PDF.
// pdfSheets(pdf) → the sheets in their order: of each its size in points (w, h), the text on it (text) and what is filled on
// it (shapes). The size is the sheet's /MediaBox (its own, or the one it has from the list of sheets above it); streams are
// inflated. A font's letters are read from its /ToUnicode table; where the PDF says what a run of signs stands for
// (/ActualText: digits set in figures of one width), that is taken instead.
// It reads what Chromium (Skia) writes and is no general PDF reader: no encryption, no object streams inside object streams,
// no inline pictures, and a form drawn into a sheet (Do) is not followed.
"use strict";
const zlib = require("zlib");

// What a sheet's own streams fill, text apart: of each filled path the box around it, in points from the sheet's top left
// corner (x0, y0, x1, y1: left, top, right, bottom), and its colour (rgb, each 0 to 1; grey and CMYK are brought to it).
// The squares of a QR are one path, so its box is the QR's. The path is followed through the stream's own changes of
// place and scale (q, Q, cm); a curve counts with its control points, so its box may be a little larger than what is drawn.
// h: the sheet's height in points (a PDF counts from the bottom left corner). A path that is only cut to or drawn as a
// line is none of them.
function shapesOf(stream, h) {
  const TOKEN = /\((?:[^()\\]|\\[\s\S])*\)|<<|>>|<[0-9A-Fa-f\s]*>|\/[^\s\/\[\]()<>{}%]*|[\[\]]|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+/g;
  const out = [], held = [], nums = [];
  let m = [1, 0, 0, 1, 0, 0], rgb = [0, 0, 0], box = null;
  const at = (x, y) => { const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]; box = box ? [Math.min(box[0], X), Math.min(box[1], Y), Math.max(box[2], X), Math.max(box[3], Y)] : [X, Y, X, Y]; };
  const last = (n) => (nums.length >= n ? nums.slice(-n) : null);
  for (const t of stream.matchAll(TOKEN)) {
    const s = t[0];
    if (/^[-+.\d]/.test(s)) { nums.push(Number(s)); continue; }
    if (!/^[A-Za-z'"*]/.test(s)) continue;               // a text, a name, a bracket: operands that are no numbers
    let v;
    if (s === "q") held.push([m, rgb]);
    else if (s === "Q") { if (held.length) [m, rgb] = held.pop(); }
    else if (s === "cm" && (v = last(6))) m = [v[0] * m[0] + v[1] * m[2], v[0] * m[1] + v[1] * m[3], v[2] * m[0] + v[3] * m[2], v[2] * m[1] + v[3] * m[3], v[4] * m[0] + v[5] * m[2] + m[4], v[4] * m[1] + v[5] * m[3] + m[5]];
    else if (s === "rg" && (v = last(3))) rgb = v;
    else if (s === "g" && (v = last(1))) rgb = [v[0], v[0], v[0]];
    else if (s === "k" && (v = last(4))) rgb = [0, 1, 2].map((i) => (1 - v[i]) * (1 - v[3]));
    else if ((s === "m" || s === "l") && (v = last(2))) at(v[0], v[1]);
    else if (s === "c" && (v = last(6))) { at(v[0], v[1]); at(v[2], v[3]); at(v[4], v[5]); }
    else if ((s === "v" || s === "y") && (v = last(4))) { at(v[0], v[1]); at(v[2], v[3]); }
    else if (s === "re" && (v = last(4))) { at(v[0], v[1]); at(v[0] + v[2], v[1]); at(v[0], v[1] + v[3]); at(v[0] + v[2], v[1] + v[3]); }
    else if (/^(f|F|f\*|B|B\*|b|b\*)$/.test(s)) { if (box) out.push({ x0: box[0], y0: h - box[3], x1: box[2], y1: h - box[1], rgb }); box = null; }
    else if (s === "S" || s === "s" || s === "n") box = null;
    nums.length = 0;
  }
  return out;
}

function pdfSheets(pdf) {
  const raw = pdf.toString("latin1"), objs = new Map();
  for (const m of raw.matchAll(/(?:^|[\r\n])(\d+) 0 obj\b([\s\S]*?)endobj/g)) {
    const at = m[2].search(/stream\r?\n/), dict = at < 0 ? m[2] : m[2].slice(0, at);
    let body = null;
    if (at >= 0) {
      const from = m.index + m[0].indexOf(m[2]) + at + m[2].slice(at).match(/stream\r?\n/)[0].length, bytes = pdf.subarray(from, raw.indexOf("endstream", from));
      try { body = /FlateDecode/.test(dict) ? zlib.inflateSync(bytes).toString("latin1") : bytes.toString("latin1"); } catch (e) { body = ""; }
    }
    objs.set(Number(m[1]), { dict, body });
  }
  // objects kept inside a compressed stream (/ObjStm): "number offset" pairs, then the objects themselves
  for (const o of [...objs.values()]) {
    if (!/\/Type\s*\/ObjStm\b/.test(o.dict) || !o.body) continue;
    const first = Number((/\/First (\d+)/.exec(o.dict) || [0, 0])[1]), head = o.body.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i + 1 < head.length; i += 2) if (!objs.has(head[i])) objs.set(head[i], { dict: o.body.slice(first + head[i + 1], i + 3 < head.length ? first + head[i + 3] : undefined), body: null });
  }
  const hex = (h) => { let s = ""; for (let i = 0; i + 4 <= h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return s; };
  const fonts = new Map();
  for (const [n, o] of objs) {
    const u = /\/ToUnicode (\d+) 0 R/.exec(o.dict), cmap = u && objs.get(Number(u[1])) ? objs.get(Number(u[1])).body || "" : null;
    if (cmap === null) continue;
    const map = new Map(), size = (/begincodespacerange\s*<([0-9A-Fa-f]+)>/.exec(cmap) || [0, "0000"])[1].length;
    for (const part of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const c of part[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(parseInt(c[1], 16), hex(c[2]));
    for (const part of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const c of part[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      for (let k = parseInt(c[1], 16), d = parseInt(c[3], 16); k <= parseInt(c[2], 16); k++, d++) map.set(k, String.fromCharCode(d));
    }
    fonts.set(n, { map, size });
  }
  // a text as the PDF writes it: (plain, a bracket with \ before it) or <FEFF, then four hex digits a letter>
  const said = (plain, hx) => (hx !== undefined ? hex(hx.replace(/^FEFF/i, "")) : plain.replace(/\\([()\\])/g, "$1"));
  const textOf = (stream, names) => {
    let font = null, out = "", actual = false;
    for (const t of stream.matchAll(/\/(\w+) [\d.]+ Tf|\/ActualText\s*(?:\(((?:[^()\\]|\\.)*)\)|<([0-9A-Fa-f]*)>)|\bEMC\b|<([0-9A-Fa-f]+)>\s*Tj|\[([^\]]*)\]\s*TJ|\bET\b/g)) {
      if (t[1]) { font = fonts.get(names.get(t[1])); continue; }
      if (t[0] === "ET") { out += "\n"; continue; }
      if (t[0] === "EMC") { actual = false; continue; }
      if (t[2] !== undefined || t[3] !== undefined) { out += said(t[2], t[3]); actual = true; continue; }
      if (actual) continue;                              // what is drawn here was said by the /ActualText before it
      for (const s of (t[4] ? [t[4]] : [...t[5].matchAll(/<([0-9A-Fa-f]+)>/g)].map((x) => x[1]))) {
        if (!font) { out += "?"; continue; }
        for (let i = 0; i + font.size <= s.length; i += font.size) out += font.map.get(parseInt(s.slice(i, i + font.size), 16)) || "?";
      }
    }
    return out;
  };
  const sheets = [], seen = new Set();
  const walk = (n, box) => {
    const o = objs.get(n);
    if (!o || seen.has(n)) return;
    seen.add(n);
    const b = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(o.dict), mine = b ? [Number(b[3]) - Number(b[1]), Number(b[4]) - Number(b[2])] : box;
    if (/\/Type\s*\/Pages\b/.test(o.dict)) { for (const k of (/\/Kids\s*\[([^\]]*)\]/.exec(o.dict) || [0, ""])[1].matchAll(/(\d+) 0 R/g)) walk(Number(k[1]), mine); return; }
    if (!/\/Type\s*\/Page\b/.test(o.dict)) return;
    const res = /\/Resources (\d+) 0 R/.exec(o.dict), where = res && objs.get(Number(res[1])) ? objs.get(Number(res[1])).dict : o.dict, names = new Map();
    for (const f of where.matchAll(/\/(F\d+) (\d+) 0 R/g)) names.set(f[1], Number(f[2]));
    const c = /\/Contents\s*(?:\[([^\]]*)\]|(\d+) 0 R)/.exec(o.dict), streams = !c ? [] : c[1] !== undefined ? [...c[1].matchAll(/(\d+) 0 R/g)].map((x) => Number(x[1])) : [Number(c[2])];
    const bodies = streams.map((s) => (objs.get(s) && objs.get(s).body) || ""), h = mine ? mine[1] : 0;
    sheets.push({ w: mine ? mine[0] : 0, h, text: bodies.map((s) => (s ? textOf(s, names) : "")).join(""), shapes: shapesOf(bodies.join("\n"), h) });
  };
  const root = [...objs.values()].find((o) => /\/Type\s*\/Catalog\b/.test(o.dict)), top = root && /\/Pages (\d+) 0 R/.exec(root.dict);
  if (top) walk(Number(top[1]), null);
  return sheets;
}

module.exports = { pdfSheets };
