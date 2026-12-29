// What a person gets who prints a page of a tool on v4 (wave 6, slice 6.3): A4, upright, from the browser's own print. The
// lists and the design / piece pages (PRINT below; a tool that is on v4 and has none here fails) are opened on their
// invented data (qa/lib/v4tools.cjs), in English and Russian, on a wide screen and on an iPad held upright, and looked at
// as the paper shows them: print styles, the width of the sheet inside its margins (the page's own @page).
//   content   what the page is about is on the paper, what must never be there is not (NEVER: Access's cards and passcodes), and the
//             browser makes a PDF of A4 sheets of it
//   cut       nothing reaches over the right edge, no box holds more than it shows (at its side or at its foot), nothing sticks out of its frame or cell
//   ink       no navy bar and no other large dark ground; the bar, the tabs, the buttons and whatever is fixed to the
//             window are not printed. Of a few buttons beside each other the chosen one may stand there as plain words (no line, no ground:
//             "Shop floor", the status in a form): that is what is read. A ground that says something (DATA: the bars of a chart, the classes) may be dark, but
//             it must print whatever the browser's setting for backgrounds (print-color-adjust)
//   heads     a table has its head, one word per column, repeated on every sheet; folded, each value has its label (a word of its
//             own, or the name its row begins with); a row is not cut in two by the end of a sheet
//   apart     in a row of a table what stands in one cell keeps APART px from what stands in the next, or two figures read as one ("27 25 955 556")
// The till's receipt (RECEIPT: after a sale, and printed again from its ticket) is another thing: a slip with the brand's
// dark head on it, on whatever paper the printer holds. A page rule would move it on that paper, so the till's margins
// are a named page (till-list) for the Tickets list and a ticket only, and the receipt is left out of the rule about
// margins on purpose. For it: no page rule reaches it, nothing but the receipt is on the paper, its head and its Training
// band may be dark, and nothing is cut at A4 and on a roll of 80 mm (2 mm kept free at each side).
// The tags of Labels (TAGS: the preview of the chosen tags is open, with or without the question after a print over it) are
// a third thing: the paper is the tag itself, one tag to a sheet of the tag's own size (58 × 31 mm, or 56 × 13 mm for the
// dumbbell), without a margin. For them the browser's PDF is read sheet by sheet (qa/lib/pdf.cjs): as many sheets as tags
// wait for the paper, each of its tag's size within a point (Chromium brings a sheet to whole pixels), each with the words
// of its own tag and no other, so none is empty; nothing but the tags is drawn; and the three rules of `cut` are asked at
// the width of the tag's sheet in place of A4. Every other rule holds for them as for any sheet. Without the preview the
// same page prints its list on A4, as every tool.
// Then changed copies, each of which must fail its own check and no other.
// Not seen here: Safari's own print (an iPad), and a printer's own margins.
// Run from anywhere:  node qa/v4-print.cjs     TOOLS=inventory one tool; V4_JOBS=n (default 4); PDF=<folder> keeps the PDFs.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const V4 = require('./lib/v4checks.cjs'), T = require('./lib/v4tools.cjs'), { pdfSheets } = require('./lib/pdf.cjs');

const PRINT = {
  catalogue: ['start', 'brands', 'list', 'model', 'model-held', 'selection', 'reports', 'client-list', 'client-model'],
  inventory: ['pieces', 'pieces-totals', 'review', 'review-answer', 'colibri', 'piece', 'piece-edit', 'import-errors', 'import-waiting', 'training'],
  crm: ['clients', 'list-full', 'list-pills', 'list-rep', 'client-overview', 'client-full-record', 'client-purchases', 'client-cleanup', 'client-history', 'client-dnc', 'client-long-names', 'cockpit', 'cockpit-manager', 'insights-full', 'insights-numbers'],
  registry: ['tickets', 'tickets-long', 'ticket', 'ticket-long', 'ticket-voided', 'ticket-compare', 'receipt', 'receipt-posted', 'receipt-training', 'ticket-receipt'],
  tasks: ['my', 'my-full', 'my-undo', 'team', 'team-full', 'team-back', 'team-waiting', 'done-full', 'archive', 'task', 'task-full', 'task-edit', 'task-edit-full', 'task-new', 'task-archived', 'task-history'],
  labels: ['list', 'list-all', 'list-price-changed', 'list-empty', 'list-many', 'preview-58', 'preview-dumbbell', 'preview-notes', 'ask-printed', 'ask-some', 'record-failed'],
  home: ['tiles', 'tiles-few-rights'],
  access: ['people', 'people-full', 'person', 'code-shown', 'code-new', 'rights-nobody', 'rights-lead', 'rights-off', 'rights-rich', 'rights-paper', 'rights-unsure', 'rights-who', 'history-all', 'history-one', 'devices', 'devices-many', 'devices-rename', 'notices', 'notices-many', 'logins', 'logins-many', 'logins-none'],
  performance: ['month', 'month-usd', 'month-neg', 'month-empty', 'year', 'year-neg', 'brands', 'brands-neg', 'incentive', 'incentive-viewer', 'inputs', 'inputs-viewer', 'managers', 'managers-past', 'my-seller', 'rules']
};
const RECEIPT = { of: ['receipt', 'receipt-posted', 'receipt-training', 'ticket-receipt'], sel: '.receipt', dark: '.rc-mast, .rc-train', roll: 76 };
// sel: the tags that wait for the paper, in their order; mm: the sheet of a tag by its layout (the tag's own class), width and height
const TAGS = { of: ['preview-58', 'preview-dumbbell', 'preview-notes', 'ask-printed', 'ask-some', 'record-failed'], sel: '#print-sheet .lbl-tag', mm: { tag_58x31: [58, 31], dumbbell_56x13: [56, 13] } };
// what must be on the paper, where it is not what the state must show on the screen: a window over the page, or an answer
// being given, is not printed
const CLIENT = ['#drawer-title', '#card-panel .frame'], WHO = ['#who-list .person-name'];
const PAPER = { 'my-undo': ['#screen-my li.task'], 'done-full': ['#screen-done li.task'], 'pieces-totals': ['#rows tr.prow'], 'review-answer': ['#rv-rows tr.rrow.open'], 'client-overview': CLIENT, 'client-purchases': CLIENT, 'client-cleanup': CLIENT, 'client-history': CLIENT,
  // Access: of People the list alone, never a card, and never a passcode, wherever it stands
  people: WHO, 'people-full': WHO, person: WHO, 'code-shown': WHO, 'code-new': WHO, 'rights-nobody': [...WHO, '#history'], 'history-all': [...WHO, '#history'], 'rights-unsure': ['#rights-host .unsure'], 'rights-who': ['#rights-host'], 'devices-rename': ['#devices .dev-num'], 'notices-many': ['#notices .ntc-body', '#notices-more-note'] };
const NEVER = { access: '#person-panel, .code, .code-row, #code-dialog' };
// the grounds that are the figure itself
const DATA = { crm: '.heat, .heat-scale i, .part, .sw, .fill, .brand-bars i, .abc', performance: '.key, .ly-bar, .br-fill, .meter, .meter-fill, .my-bar, .my-fill' };
const WINDOWS = [[1280, 800], [768, 1024]], A4 = 210 / 25.4 * 96, MM = 96 / 25.4, PT = 72 / 25.4;
const CHECKS = ['content', 'cut', 'ink', 'heads', 'apart'];
const APART = 4;         // px, and half as much again as the space inside a figure of 11 px (2.8)
const DARK_MAX = 4000;   // px²: about 2.8 cm², a tag or a badge
const known = JSON.parse(fs.readFileSync(path.join(__dirname, 'v4-known.json'), 'utf8')).tools;
const only = (process.env.TOOLS || '').split(',').filter(Boolean), JOBS = Math.max(1, Number(process.env.V4_JOBS) || 4), PDF = process.env.PDF;

async function onPaper(o) {
  const out = { content: [], cut: [], ink: [], heads: [], apart: [] }, page = o.page, slip = o.tool === T.TOOLS.registry && RECEIPT.of.includes(o.state.name) ? RECEIPT : null, add = (k, list) => list.forEach(f => out[k].push(f.selector + ': ' + f.detail));
  // the tags that wait for the paper: of each its layout and its words, one after the other
  const tags = o.tool === T.TOOLS.labels && TAGS.of.includes(o.state.name) ? TAGS : null;
  const waits = tags ? await page.$$eval(tags.sel, (ns) => ns.map(n => ({ layout: Array.from(n.classList).find(c => c !== 'lbl-tag'), words: Array.from(n.querySelectorAll('.tbox')).map(b => b.textContent).join('') }))) : [];
  // the browser's own PDF first, from the window as it stands
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true, margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' } });
  const text = pdf.toString('latin1'), sheets = (text.match(/\/Type\s*\/Page\b/g) || []).length, box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(text);
  if (tags) {
    const got = pdfSheets(pdf), flat = (t) => t.replace(/\s+/g, ''), pt = (n) => Math.round(n * 100) / 100;
    if (!waits.length || got.length !== waits.length) out.content.push('the PDF: ' + got.length + ' sheets for ' + waits.length + ' tags; expected a sheet for each tag and none more');
    got.forEach((sh, i) => {
      const t = waits[i], mm = t && tags.mm[t.layout];
      if (mm && (Math.abs(sh.w - mm[0] * PT) > 1 || Math.abs(sh.h - mm[1] * PT) > 1)) out.content.push('the PDF: sheet ' + (i + 1) + ' is ' + pt(sh.w) + ' × ' + pt(sh.h) + ' pt; expected its tag\'s ' + mm[0] + ' × ' + mm[1] + ' mm (' + pt(mm[0] * PT) + ' × ' + pt(mm[1] * PT) + ' pt)');
      if (!t || !mm || flat(sh.text) !== flat(t.words)) out.content.push('the PDF: sheet ' + (i + 1) + (flat(sh.text) ? ' reads "' + flat(sh.text).slice(0, 40) + '"; expected ' + (t ? 'its tag and nothing else, "' + flat(t.words).slice(0, 40) + '"' : 'no such sheet') : ' is empty'));
    });
  } else if (!sheets || !box || Math.abs(box[1] - 595) > 2 || Math.abs(box[2] - 842) > 2) out.content.push('the PDF: ' + sheets + ' sheets of ' + (box ? box[1] + ' × ' + box[2] : '?') + ' pt; expected upright A4');
  // what a page does itself just before it is printed (a box's text as text, folded parts opened): a real print says so, the emulated one does not
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  // the margins of the page this screen is printed on: a named page (the till), else the one rule of the whole tool
  const margin = await page.evaluate((slip) => {
    const px = (v) => { const m = /^([\d.]+)(mm|cm|in|px|pt)$/.exec(v || ''); return m ? m[1] * { mm: 96 / 25.4, cm: 96 / 2.54, in: 96, px: 1, pt: 96 / 72 }[m[2]] : null; };
    const name = getComputedStyle(document.body).page, rules = [];
    for (const s of document.styleSheets) for (const r of s.cssRules) if (r instanceof CSSPageRule) rules.push(r);
    if (slip) {
      const n = Array.from(document.querySelectorAll('html, body, body *')).find(n => (n.contains(document.querySelector(slip)) || n.closest(slip)) && getComputedStyle(n).page !== 'auto');
      return rules.some(r => !r.selectorText) ? 'a page rule for the whole tool' : n ? 'the page "' + getComputedStyle(n).page + '"' : null;
    }
    const r = rules.filter(r => (name && name !== 'auto' ? r.selectorText === name : !r.selectorText)).pop(), at = r && [px(r.style.marginLeft), px(r.style.marginRight)];
    return at && at.every(x => x !== null) ? at : null;
  }, slip && slip.sel);
  if (slip ? margin : !margin) out.content.push(slip ? margin + ' reaches the receipt; its paper is the printer\'s' : 'the page gives no @page margins');
  // the width of the paper: A4 inside its margins; for a tag its own sheet (to the next whole pixel)
  const sheet = tags && waits.length && tags.mm[waits[0].layout];
  await page.setViewportSize({ width: sheet ? Math.ceil(sheet[0] * MM) : Math.floor(A4 - (margin && !slip ? margin[0] + margin[1] : 20 * MM)), height: 1000 });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await V4.ensure(page);
  const gone = await page.evaluate((sels) => sels.filter(s => !Array.from(document.querySelectorAll(s)).some(window.__v4.drawn)), tags ? [tags.sel] : PAPER[o.state.name] || o.state.here.filter(s => !s.startsWith('.kit-head')));
  gone.forEach(s => out.content.push(s + ': not on the paper'));
  const never = NEVER[o.tool.id];
  if (never && await page.evaluate((s) => Array.from(document.querySelectorAll(s)).some(window.__v4.drawn), never)) out.content.push('a card or a passcode is on the paper');      // not said which, nor what it reads
  for (const c of ['pageScroll', 'boxScroll', 'spill']) add('cut', await V4.CHECKS[c](page, { spillOuter: true }));
  if (slip) {
    const beside = await page.evaluate((sel) => Array.from(document.querySelectorAll('body *')).filter(n => window.__v4.drawn(n) && !n.closest(sel) && Array.from(n.childNodes).some(t => t.nodeType === 3 && t.data.trim())).map(window.__v4.desc), slip.sel);
    if (beside.length) out.content.push(beside.slice(0, 3).join(', ') + ': on the paper beside the receipt');
    const a4 = page.viewportSize();
    await page.setViewportSize({ width: Math.floor(slip.roll * MM), height: 1000 });
    for (const c of ['pageScroll', 'boxScroll', 'spill']) add('cut', (await V4.CHECKS[c](page, { spillOuter: true })).map(f => Object.assign(f, { detail: f.detail + ' (80 mm)' })));
    await page.setViewportSize(a4);
  }
  if (tags) {
    // whatever is drawn and is neither a tag, nor in one, nor around one
    const beside = await page.evaluate((sel) => { const ts = Array.from(document.querySelectorAll(sel)); return Array.from(document.querySelectorAll('body *')).filter(n => window.__v4.drawn(n) && !n.closest(sel) && !ts.some(t => n.contains(t))).map(window.__v4.desc); }, tags.sel);
    if (beside.length) out.content.push(beside.slice(0, 3).join(', ') + ': on the paper beside the tags');
  }
  const more = await page.evaluate(([MAX, dark, data, APART]) => {
    const V = window.__v4, ink = [], heads = [], short = [], apart = [], words = (n) => n.textContent.replace(/\s+/g, ' ').trim();
    for (const n of document.querySelectorAll('body *')) {
      if (!V.drawn(n)) continue;
      const cs = getComputedStyle(n), r = n.getBoundingClientRect(), m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(cs.backgroundColor);
      if (data && n.matches(data)) {
        if (m && m[4] !== '0' && cs.printColorAdjust !== 'exact') ink.push(V.desc(n) + ': its colour says something, and a browser leaves it out');
      } else if (m && m[4] !== '0' && (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255 < 0.4 && r.width * r.height > MAX && !(dark && n.closest(dark))) ink.push(V.desc(n) + ': a dark ground of ' + Math.round(r.width) + ' × ' + Math.round(r.height) + ' px');
      else if (n.matches('.kit-head, .kit-tabs, .btn') && !(n.matches('.seg > [aria-pressed="true"]') && cs.borderTopStyle === 'none' && cs.borderBottomStyle === 'none' && (!m || m[4] === '0'))) ink.push(V.desc(n) + ': a control on paper');
      if (cs.overflowY !== 'visible' && n.scrollHeight > n.clientHeight + 2 && r.height > 2) short.push(V.desc(n) + ': shows ' + n.clientHeight + ' px of its ' + n.scrollHeight);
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
        const named = (r) => { const c = Array.from(r.cells).filter(V.drawn); return c.length === 2 && c[0].matches('th[scope="row"]') && words(c[0]); };
        const cells = rows.filter(r => !named(r)).flatMap(r => Array.from(r.querySelectorAll('td[data-label]'))).filter(c => V.drawn(c) && (words(c) || c.querySelector('input, select, textarea'))), bare = cells.find(c => /^(none|normal|"")$/.test(getComputedStyle(c, '::before').content));
        if (!cells.length && !rows.every(named)) heads.push(V.desc(t) + ': neither a head nor labels'); else if (bare) heads.push(V.desc(bare) + ': a value without its label');
      }
      const cut = rows.find(r => getComputedStyle(r).breakInside !== 'avoid');
      if (cut) heads.push(V.desc(cut) + ': a row may be cut in two by the end of a sheet');
      if (!head) continue;      // folded: one cell under the other
      // where the words of a cell stand (its lines), not the cell, and none that are only read out (a box of 1 px); the least room of the whole table is said
      const ink = (c) => {
        const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), out = [];
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          let up = n.parentElement; while (up !== c && up.getBoundingClientRect().width > 1) up = up.parentElement;
          if (up !== c || !n.data.trim()) continue;
          const g = document.createRange(); g.selectNodeContents(n); out.push(...Array.from(g.getClientRects()).filter(r => r.width && r.height));
        }
        return out;
      };
      let least = null;
      for (const r of [head, ...rows, ...(t.tFoot ? Array.from(t.tFoot.rows).filter(V.drawn) : [])]) {
        const cells = Array.from(r.cells).filter(c => V.drawn(c) && words(c)).map(c => ({ c, at: ink(c) })).filter(x => x.at.length);
        cells.forEach((x, i) => { if (!i) return; const was = cells[i - 1], room = Math.min(...x.at.map(q => q.left)) - Math.max(...was.at.map(q => q.right)); if (!least || room < least.room) least = { room, text: words(was.c).slice(-20) + ' | ' + words(x.c).slice(0, 20) }; });
      }
      if (least && least.room < APART - .05) apart.push(V.desc(t) + ': ' + Math.round(least.room * 10) / 10 + ' px between "' + least.text + '"');
    }
    return { ink: ink.slice(0, 8), heads: heads.slice(0, 8), short: short.slice(0, 4), apart: apart.slice(0, 4) };
  }, [DARK_MAX, slip && slip.dark, Object.keys(DATA).filter(id => T.TOOLS[id] === o.tool).map(id => DATA[id])[0], APART]);
  out.ink.push(...more.ink); out.heads.push(...more.heads); out.cut.push(...more.short); out.apart.push(...more.apart);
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
  { fault: 'a margin for the whole till, which moves the receipt', tool: 'registry', state: 'receipt-posted', fails: ['content'], edit: css('@page{margin:20mm}') },
  { fault: 'the margins of a ticket on its receipt too', tool: 'registry', state: 'ticket-receipt', fails: ['content'], edit: css('@media print{body{page:till-list!important}}') },
  { fault: 'the panel beside the receipt printed with it', tool: 'registry', state: 'receipt-posted', fails: ['content'], edit: css('@media print{.saved-panel{display:block!important}}') },
  { fault: 'a receipt wider than the roll', tool: 'registry', state: 'receipt', fails: ['cut'], edit: css('@media print{.receipt{min-width:340px!important}}') },
  { fault: 'the Tickets list with the margins of nobody', tool: 'registry', state: 'tickets', fails: ['content'], edit: css('@media print{body{page:auto!important}}') },
  { fault: 'a dark head on the Tickets list', tool: 'registry', state: 'tickets', fails: ['ink'], edit: css('@media print{.tk-asked{background:#001A4A!important}}') },
  { fault: 'the clients in blocks without a head, as on a phone', tool: 'crm', state: 'clients', fails: ['heads'], edit: css('@media print{table.clients thead{display:none!important}}') },
  { fault: 'the bar at the foot of a client printed', tool: 'crm', state: 'client-overview', fails: ['ink'], edit: css('@media print{.drawer-foot{display:flex!important;position:fixed;bottom:0}}') },
  { fault: 'the matrix without its shades', tool: 'crm', state: 'insights-full', fails: ['ink'], edit: css('@media print{.heat{print-color-adjust:economy!important;-webkit-print-color-adjust:economy!important}}') },
  { fault: 'the details without their names', tool: 'crm', state: 'client-cleanup', fails: ['heads'], edit: css('@media print{.tbl.details th{display:none!important}}') },
  { fault: 'the lying bars of the brands left to the browser', tool: 'performance', state: 'brands', fails: ['ink'], edit: css('@media print{.ly-bar{print-color-adjust:economy!important;-webkit-print-color-adjust:economy!important}}') },
  { fault: 'a chart as wide as the screen it was drawn on', tool: 'performance', state: 'year', fails: ['cut'], edit: css('@media print{.chart-plot svg{width:1100px!important;max-width:none!important}}') },
  { fault: 'the figures of a year run together, as they did until slice 6.7', tool: 'performance', state: 'year', fails: ['apart'], edit: css('@media print{.tbl.yr-months.paper :is(td,th):is(td,th){padding-left:1px!important;padding-right:1px!important;border-left:0!important}}') },
  { fault: 'the split of the plan, folded, without the names of its fields', tool: 'performance', state: 'inputs', fails: ['heads'], edit: css('@media print{.tbl.in-split td::before{content:none!important}}') },
  { fault: 'the navy result tags of a manager as dark blocks', tool: 'performance', state: 'managers', fails: ['ink'], edit: css('@media print{.mgr-lines .tag.act{background:#082966!important}}') },
  { fault: 'a long task cut at the foot of the window', tool: 'tasks', state: 'task-full', fails: ['cut'], edit: css('@media print{#task-panel{max-height:700px!important;overflow-y:auto!important}}') },
  { fault: 'the open task fixed to the window, on every sheet', tool: 'tasks', state: 'task-full', fails: ['ink'], edit: css('@media print{#task-panel{position:fixed!important}}') },
  { fault: 'the ribbon printed as a button', tool: 'tasks', state: 'my', fails: ['ink'], edit: css('@media print{.seg .btn[aria-pressed="true"]{border:1px solid #082966!important}}') },
  { fault: 'Edit and × printed over a task', tool: 'tasks', state: 'task', fails: ['ink'], edit: css('@media print{.panel-head .btn{display:inline-flex!important}}') },
  { fault: 'the greyed tiles of Home wider than the sheet', tool: 'home', state: 'tiles-few-rights', fails: ['cut'], edit: css('@media print{#tools{width:900px!important}}') },
  { fault: 'a looked-up passcode printed with its card', tool: 'access', state: 'code-shown', fails: ['content'], edit: css('@media print{#one #person-panel{display:block!important}#one #person-panel .btn{display:none!important}}') },
  { fault: 'the devices folded into blocks, as in a narrow frame, without their labels', tool: 'access', state: 'devices', fails: ['heads'], edit: css('@media print{.tbl.devices thead{display:none!important}}') },
  { fault: 'the matrix of sign-ins as wide as a screen', tool: 'access', state: 'logins-many', fails: ['cut'], edit: css('@media print{.tbl.usage{width:1100px!important}}') },
  { fault: 'the pieces of Labels as wide as what they hold, as they printed until the tool joined these checks', tool: 'labels', state: 'list-many', fails: ['cut'], edit: css('@media print{.tbl.pieces{table-layout:auto!important}.tbl.pieces td{white-space:nowrap!important}}') },
  { fault: 'the line of an empty list of Labels across the tick boxes that are not printed', tool: 'labels', state: 'list-empty', fails: ['heads'], edit: css('@media print{.tbl.pieces .empty td.c-pick{display:table-cell!important}}') },
  { fault: 'an empty sheet after the last tag', tool: 'labels', state: 'preview-58', fails: ['content'], edit: css('@media print{#print-sheet::after{content:"";display:block;height:1px}}') },
  { fault: 'the tags on the A4 of the list', tool: 'labels', state: 'preview-58', fails: ['content'], edit: css('@media print{#print-sheet .lbl-tag{page:auto!important}}') },
  { fault: 'a dumbbell on the sheet of the other tag', tool: 'labels', state: 'preview-dumbbell', fails: ['content'], edit: css('@media print{#print-sheet .lbl-tag.dumbbell_56x13{page:tag-58x31!important}}') },
  { fault: 'the line that names the printer printed with the tags', tool: 'labels', state: 'preview-notes', fails: ['content'], edit: css('@media print{body.printing-tags>#print-view{display:block!important;position:static!important}#print-view .pv-head,#print-view .pv-body>:not(#print-printer){display:none!important}#print-view .pv-body{overflow:visible!important;padding:0!important}}') },
  { fault: 'a tag wider than its sheet', tool: 'labels', state: 'preview-58', fails: ['cut'], edit: css('@media print{#print-sheet .lbl-tag{width:70mm!important}}') },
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
      } catch (e) { j.out = { content: ['did not run to the end: ' + e.message.split('\n')[0]], cut: [], ink: [], heads: [], apart: [] }; }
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
