// What a person gets who prints a page of a tool on v4 (wave 6, slice 6.3): A4, upright, from the browser's own print. The
// lists and the design / piece pages (PRINT below; a tool that is on v4 and has none here fails) are opened on their
// invented data (qa/lib/v4tools.cjs), in English and Russian, on a wide screen and on an iPad held upright, and looked at
// as the paper shows them: print styles, the width of the sheet inside its margins (the page's own @page).
//   content   what the page is about is on the paper, and the browser makes a PDF of A4 sheets of it
//   cut       nothing reaches over the right edge, no box holds more than it shows, nothing sticks out of its frame or cell
//   ink       no navy bar and no other large dark ground; the bar, the tabs, the buttons and whatever is fixed to the
//             window are not printed
//   heads     a table has its head, one word per column, repeated on every sheet; folded, each value has its label; a row
//             is not cut in two by the end of a sheet
// Then changed copies, each of which must fail its own check and no other.
// Not seen here: Safari's own print (an iPad), and a printer's own margins.
// Run from anywhere:  node qa/v4-print.cjs     TOOLS=inventory one tool; V4_JOBS=n (default 4); PDF=<folder> keeps the PDFs.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const V4 = require('./lib/v4checks.cjs'), T = require('./lib/v4tools.cjs');

const PRINT = {
  catalogue: ['start', 'brands', 'list', 'model', 'model-held', 'selection', 'reports', 'client-list', 'client-model'],
  inventory: ['pieces', 'pieces-totals', 'review', 'review-answer', 'colibri', 'piece', 'piece-edit', 'import-errors', 'import-waiting', 'training']
};
// what must be on the paper, where it is not what the state must show on the screen: a window over the page, or an answer
// being given, is not printed
const PAPER = { 'pieces-totals': ['#rows tr.prow'], 'review-answer': ['#rv-rows tr.rrow.open'] };
const WINDOWS = [[1280, 800], [768, 1024]], A4 = 210 / 25.4 * 96, MM = 96 / 25.4;
const CHECKS = ['content', 'cut', 'ink', 'heads'];
const DARK_MAX = 4000;   // px²: about 2.8 cm², a tag or a badge
const known = JSON.parse(fs.readFileSync(path.join(__dirname, 'v4-known.json'), 'utf8')).tools;
const only = (process.env.TOOLS || '').split(',').filter(Boolean), JOBS = Math.max(1, Number(process.env.V4_JOBS) || 4), PDF = process.env.PDF;

async function onPaper(o) {
  const out = { content: [], cut: [], ink: [], heads: [] }, page = o.page, add = (k, list) => list.forEach(f => out[k].push(f.selector + ': ' + f.detail));
  // the browser's own PDF first, from the window as it stands
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true, margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' } });
  const text = pdf.toString('latin1'), sheets = (text.match(/\/Type\s*\/Page\b/g) || []).length, box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(text);
  if (!sheets || !box || Math.abs(box[1] - 595) > 2 || Math.abs(box[2] - 842) > 2) out.content.push('the PDF: ' + sheets + ' sheets of ' + (box ? box[1] + ' × ' + box[2] : '?') + ' pt; expected upright A4');
  await page.emulateMedia({ media: 'print' });
  const margin = await page.evaluate(() => {
    const px = (v) => { const m = /^([\d.]+)(mm|cm|in|px|pt)$/.exec(v || ''); return m ? m[1] * { mm: 96 / 25.4, cm: 96 / 2.54, in: 96, px: 1, pt: 96 / 72 }[m[2]] : null; };
    let at = null;
    for (const s of document.styleSheets) for (const r of s.cssRules) if (r instanceof CSSPageRule && !r.selectorText) at = [px(r.style.marginLeft), px(r.style.marginRight)];
    return at && at.every(x => x !== null) ? at : null;
  });
  if (!margin) out.content.push('the page gives no @page margins');
  await page.setViewportSize({ width: Math.floor(A4 - (margin ? margin[0] + margin[1] : 20 * MM)), height: 1000 });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await V4.ensure(page);
  const gone = await page.evaluate((sels) => sels.filter(s => !Array.from(document.querySelectorAll(s)).some(window.__v4.drawn)), PAPER[o.state.name] || o.state.here.filter(s => !s.startsWith('.kit-head')));
  gone.forEach(s => out.content.push(s + ': not on the paper'));
  for (const c of ['pageScroll', 'boxScroll', 'spill']) add('cut', await V4.CHECKS[c](page, { spillOuter: true }));
  const more = await page.evaluate((MAX) => {
    const V = window.__v4, ink = [], heads = [], words = (n) => n.textContent.replace(/\s+/g, ' ').trim();
    for (const n of document.querySelectorAll('body *')) {
      if (!V.drawn(n)) continue;
      const cs = getComputedStyle(n), r = n.getBoundingClientRect(), m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(cs.backgroundColor);
      if (m && m[4] !== '0' && (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255 < 0.4 && r.width * r.height > MAX) ink.push(V.desc(n) + ': a dark ground of ' + Math.round(r.width) + ' × ' + Math.round(r.height) + ' px');
      else if (n.matches('.kit-head, .kit-tabs, .btn')) ink.push(V.desc(n) + ': a control on paper');
      if (cs.position === 'fixed' && r.right > 0 && r.bottom > 0) ink.push(V.desc(n) + ': fixed to the window, so on every sheet over the text');
    }
    for (const t of document.querySelectorAll('.tbl')) {
      if (!V.drawn(t)) continue;
      const cols = (row) => Array.from(row.cells).filter(V.drawn).reduce((a, c) => a + c.colSpan, 0);
      const rows = Array.from(t.tBodies).flatMap(b => Array.from(b.rows)).filter(V.drawn), head = t.tHead && Array.from(t.tHead.rows).find(r => Array.from(r.cells).some(V.drawn));
      if (!rows.length) { heads.push(V.desc(t) + ': no rows'); continue; }
      if (head) {
        if (getComputedStyle(t.tHead).display !== 'table-header-group') heads.push(V.desc(t) + ': the head is not repeated on the next sheet');
        const btn = Array.from(head.querySelectorAll('button')).find(V.drawn);
        if (btn) heads.push(V.desc(btn) + ': a button in a head; Chromium leaves it out where the head comes back on the next sheet');
        const bad = rows.find(r => cols(r) !== cols(head));
        if (bad) heads.push(V.desc(bad) + ': ' + cols(bad) + ' columns under a head of ' + cols(head));
      } else {
        const cells = rows.flatMap(r => Array.from(r.querySelectorAll('td[data-label]'))).filter(c => V.drawn(c) && words(c)), bare = cells.find(c => /^(none|normal|"")$/.test(getComputedStyle(c, '::before').content));
        if (!cells.length) heads.push(V.desc(t) + ': neither a head nor labels'); else if (bare) heads.push(V.desc(bare) + ': a value without its label');
      }
      const cut = rows.find(r => getComputedStyle(r).breakInside !== 'avoid');
      if (cut) heads.push(V.desc(cut) + ': a row may be cut in two by the end of a sheet');
    }
    return { ink: ink.slice(0, 8), heads: heads.slice(0, 8) };
  }, DARK_MAX);
  out.ink.push(...more.ink); out.heads.push(...more.heads);
  o.errors.forEach(e => out.content.push(e));
  return { out, pdf, sheets };
}

const css = (text) => (html) => { const i = html.lastIndexOf('</head>'); return html.slice(0, i) + '<style>' + text + '</style>' + html.slice(i); };
const PROOF = [
  { fault: 'the bar printed', tool: 'inventory', state: 'pieces', fails: ['ink'], edit: css('@media print{.kit-top,.kit-head{display:flex!important}}') },
  { fault: 'a navy chip printed', tool: 'catalogue', state: 'list', fails: ['ink'], edit: css('@media print{.count-line{background:#082966!important}}') },
  { fault: 'the button of a report printed', tool: 'catalogue', state: 'reports', fails: ['ink'], edit: css('@media print{.rep .btn{display:inline-flex!important}}') },
  { fault: 'a table wider than the sheet', tool: 'inventory', state: 'pieces', fails: ['cut'], edit: css('@media print{.tbl.pieces{width:900px!important}}') },
  { fault: 'the sheet as wide as a screen', tool: 'catalogue', state: 'model', fails: ['cut'], edit: css('@media print{main{width:1000px}}') },
  { fault: 'the pieces without their head', tool: 'inventory', state: 'pieces', fails: ['heads'], edit: css('@media print{.tbl.pieces thead{display:none!important}}') },
  { fault: 'a folded table without its labels', tool: 'inventory', state: 'colibri', fails: ['heads'], edit: css('@media print{.tbl.diffs td::before{content:none!important}}') },
  { fault: 'a head that does not come back on the next sheet', tool: 'inventory', state: 'review', fails: ['heads'], edit: css('@media print{.tbl.reviews thead{display:table-row-group!important}}') },
  { fault: 'headings that are buttons, lost from the second sheet on', tool: 'inventory', state: 'pieces', fails: ['heads'], edit: css('@media print{.th-sort{display:inline-flex!important}}') },
  { fault: 'rows cut in two', tool: 'inventory', state: 'review', fails: ['heads'], edit: css('@media print{.tbl tr{break-inside:auto!important}}') },
  { fault: 'an empty sheet, as the Catalogue printed until slice 6.3', tool: 'catalogue', state: 'list', fails: ['content'], edit: css('@media print{body>*:not(#print){display:none!important}}') },
  { fault: 'a page laid on its side', tool: 'inventory', state: 'piece', fails: ['content'], edit: css('@page{size:A4 landscape}') }
];

async function main() {
  const t0 = Date.now(), jobs = [], done = [];
  let pass = 0, fail = 0;
  const say = (ok, text) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + text); };
  const tools = Object.keys(T.TOOLS).filter(id => known[id] && known[id].done && (!only.length || only.includes(id)));
  for (const id of tools) {
    if (!PRINT[id]) { say(false, id + ' is on v4 and has no states in PRINT'); continue; }
    for (const state of PRINT[id]) for (const lang of ['en', 'ru']) for (const [w, h] of WINDOWS) jobs.push({ tool: id, state, lang, w, h });
  }
  for (const p of PROOF) if (tools.includes(p.tool)) jobs.push({ tool: p.tool, state: p.state, lang: 'ru', w: 1280, h: 800, proof: p });
  const views = jobs.slice(), browser = await chromium.launch();
  const worker = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      let o = null;
      try {
        o = await T.open(browser, { tool: j.tool, state: j.state, lang: j.lang, w: j.w, h: j.h, transform: j.proof && j.proof.edit });
        const r = await onPaper(o);
        j.out = r.out; j.sheets = r.sheets;
        if (PDF && !j.proof) { fs.mkdirSync(PDF, { recursive: true }); fs.writeFileSync(path.join(PDF, [j.tool, j.state, j.lang, j.w].join('-') + '.pdf'), r.pdf); }
      } catch (e) { j.out = { content: ['did not run to the end: ' + e.message.split('\n')[0]], cut: [], ink: [], heads: [] }; }
      if (o) await o.close().catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(JOBS, jobs.length) }, worker));
  await browser.close();
  for (const id of tools) for (const state of PRINT[id] || []) {
    const mine = views.filter(j => !j.proof && j.tool === id && j.state === state);
    for (const c of CHECKS) {
      const bad = mine.filter(j => j.out[c].length);
      say(!bad.length, id + ' ' + state + ', ' + c + ': ' + (mine.length - bad.length) + ' of ' + mine.length + (c === 'content' ? ' (' + mine.map(j => j.sheets).join(', ') + ' sheets)' : ''));
      bad.slice(0, 2).forEach(j => j.out[c].slice(0, 4).forEach(x => console.log('       ' + j.lang + ' from ' + j.w + ' px  ' + x)));
    }
  }
  for (const j of views.filter(j => j.proof)) {
    const got = CHECKS.filter(c => j.out[c].length);
    say(got.join() === j.proof.fails.join(), 'proof: ' + j.proof.fault + ' (' + j.tool + ' ' + j.state + ') fails ' + (got.join(', ') || 'nothing') + (got.join() === j.proof.fails.join() ? '' : '; expected ' + j.proof.fails.join(', ') + ' | ' + got.map(c => j.out[c][0]).join(' | ')));
  }
  if (!only.length || !tools.length) say(tools.length > 0, 'tools on v4: ' + (tools.join(', ') || 'none'));
  console.log('v4-print: ' + views.length + ' views in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); console.log('0 passed, 1 failed'); process.exit(1); });
