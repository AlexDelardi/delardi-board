// The proof that the v4 gate fails (wave 6, slice 6.1, task 6.1-4; guideline v4 section 8, "Proof").
// At least one deliberately broken copy of the model page (qa/fixtures/v4/kit.html; for what the kit draws, of
// the kit's own file it loads: ui/kit.css, ui/shell.js, ui/fold.js) for each counted check of the sweep
// (every check in qa/lib/v4checks.cjs CHECKS, the model page's fixture check and pageErrors), more where a check can
// miss a fault in more than one way (the VIS-18 copies below are faults an outside review found passing). Each copy is made at run time
// from kit.html by one small edit (a style put in, or one piece of its script changed) and served under the page's own
// address; nothing is committed twice. Each copy is opened in a few views where its fault shows (sizes, states,
// languages) and every check of the sweep's plan is run in each view, exactly as qa/v4-kit.cjs runs them
// (qa/lib/v4sweep.cjs).
// A copy passes the proof when its own check fails in every one of its views and no other check fails in any of them.
// A fault that cannot be kept apart from a neighbouring check may name that check under `allowed`, with its reason;
// none does today. Before the broken copies, the page as it is must pass every check in the same views (so a copy's
// failure comes from its edit).
// Prints one line per copy ("own check failed: yes; other checks failing: none"), then one total line
// ("N passed, M failed", read by qa/run-all.sh); exits non-zero when any copy does not fail its own check, trips
// another, or an edit no longer finds its place in kit.html.
// Run from anywhere:  node qa/v4-proof.cjs        Options: ONLY=check,check (copies by their check); V4_JOBS=n (default 4);
//                     V4_VERBOSE=1 prints every finding.
'use strict';
const { chromium } = require('playwright');
const S = require('./lib/v4sweep.cjs');

const URL = S.BASE + S.KIT;
const JOBS = Math.max(1, Number(process.env.V4_JOBS) || 4);
const ONLY = (process.env.ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const VERBOSE = process.env.V4_VERBOSE === '1';

// The edits. css() puts a style block in at the end of the head (after the page's own, so it wins); swap() changes one
// piece of the page's text that must occur exactly once (a changed page stops the proof instead of passing it).
const css = (text) => (html) => swap('</head>', '<style id="v4-proof">' + text + '</style>\n</head>')(html);
const swap = (from, to) => (html) => {
  const n = html.split(from).length - 1;
  if (n !== 1) throw new Error('the edit expects ' + JSON.stringify(from.slice(0, 60)) + ' once in the file it changes; found ' + n);
  return html.replace(from, () => to);
};
// The pinning is the kit's: its broken copies change ui/shell.js, served in place of the real one.
// So are the frames, the tables, the matrix (ui/kit.css, "The v4 look") and the folding (ui/fold.js).
const KITCSS = 'ui/kit.css', FOLD = 'ui/fold.js';
const SHELL = 'ui/shell.js', RULE = '(barH + tabsH) / winH >= 0.2';
const view = (w, h, st, lang) => ({ w, h, st, lang });
const both = (w, h, st) => [view(w, h, st, 'en'), view(w, h, st, 'ru')];

// At least one copy per counted check (a second one where section 8 or the plan names a second fault: a frame drawn
// white on white, a table clipped at the limit plus one). `fault` says what is broken, as a person would see it.
const VARIANTS = [
  { check: 'pageErrors', fault: 'a script error after the page has loaded',
    edit: swap('</body>', '<script>window.addEventListener("load", function () { throw new Error("v4-proof: a deliberate script error"); });</script>\n</body>'),
    views: [view(360, 740, 'default', 'en'), view(1280, 800, 'default', 'ru')] },
  { check: 'pageScroll', fault: 'a 40 px mark past the right edge makes the page wider than the window',
    edit: css('html::after{content:"";position:absolute;top:0;left:100%;width:40px;height:1px}'),
    views: [view(360, 740, 'default', 'en'), view(1280, 800, 'default', 'ru')] },
  { check: 'boxScroll', fault: 'the page title is a box that scrolls sideways (a 3000 px strip inside it)',
    edit: css('.head h1{overflow-x:auto}.head h1::after{content:"";display:inline-block;width:3000px;height:1px;vertical-align:top}'),
    views: [view(360, 740, 'default', 'ru'), view(1280, 800, 'tab-lines', 'en')] },
  { check: 'spill', fault: 'each frame heading sticks 30 px out of its frame on the left',
    edit: css('.frame>.h2{position:relative;left:-30px}'),
    views: [view(390, 844, 'default', 'en'), view(1280, 800, 'tab-matrix', 'ru')] },
  { check: 'mixedFrame', fault: 'a flat (unframed) area stands beside the framed Summary',
    edit: swap("A.two = '<div class=\"two\">", "A.two = '<div class=\"two\"><div class=\"v4-flat\" style=\"min-height:160px\"><p>' + t.notesText + '</p></div>"),
    // three across from 900 px, so the flat area, Summary and Notes share one row
    extra: css('@media (min-width:900px){.two{grid-template-columns:repeat(3,minmax(0,1fr))}}'),
    views: both(1280, 800, 'default') },
  { check: 'bar', fault: 'the bar has lost its Lock button (tablet and desktop)',
    edit: css('.kit-head [data-part="lock"]{display:none}'),
    views: [view(768, 1024, 'default', 'en'), view(1280, 800, 'default', 'ru')] },
  { check: 'tabs', fault: 'the tab row does not wrap (it still fits on one line here)',
    edit: css('.kit-tabs{flex-wrap:nowrap}'),
    views: both(1280, 800, 'default') },
  { check: 'menu', fault: 'the menu panel is 300 px wide on desktop, not 320',
    edit: css('#kit-menu .kit-shell-panel{width:300px !important;max-width:300px !important}'),
    views: both(1280, 800, 'menu') },
  { check: 'currency', fault: 'a second Currency switch on the page, beside the period',
    edit: swap("'<div class=\"head\"><h1>' + (tab === 'overview' ? t.title : t[tab]) + '</h1>",
      "'<div class=\"head\"><h1>' + (tab === 'overview' ? t.title : t[tab]) + '</h1><span class=\"seg\" role=\"group\" aria-label=\"' + t.currency + '\"><button class=\"btn\" type=\"button\">' + t.som + '</button><button class=\"btn\" type=\"button\" style=\"min-width:44px\">$</button></span>"),
    views: [view(360, 740, 'default', 'ru'), view(1280, 800, 'default', 'en')] },
  { check: 'phoneTabs', fault: 'on a phone the tab row scrolls away with the page',
    edit: css('@media (max-width:599px){.kit-top{position:static}}'),
    views: [view(360, 740, 'default', 'en'), view(390, 844, 'default', 'ru')] },
  { check: 'pinning', fault: 'the tablet rule uses a fixed height (500 px) instead of the measured 20%: at 768 × 525 the bar stays',
    file: SHELL, edit: swap(RULE, 'winH <= 500'),
    views: both(768, 525, 'default') },
  { check: 'pinning', id: 'pinning (too early)', fault: 'the tablet rule lets the bar go at 10% of the height: at 768 × 526 the bar scrolls away although it should stay',
    file: SHELL, edit: swap(RULE, '(barH + tabsH) / winH >= 0.1'),
    views: both(768, 526, 'default') },
  { check: 'pinning', id: 'pinning (hidden focus)', fault: 'the bar that has scrolled away does not come back for the keyboard: Shift+Tab from the first tab goes out of sight',
    file: KITCSS, edit: swap('.kit-bar-held .kit-top { top: 0; }', ''),
    views: both(768, 525, 'default') },
  { check: 'pinning', id: 'pinning (no way back)', fault: 'Shift+Tab from the first tab never reaches the bar that has scrolled away',
    file: SHELL, edit: swap("  on('focusout', kitPinHoldSoon);", "  on('focusout', kitPinHoldSoon);\n  on('keydown', e => { if (e.key === 'Tab' && e.shiftKey && window.scrollY > 0 && e.target.closest('.kit-tabs')) e.preventDefault(); });"),
    views: both(768, 525, 'default') },
  { check: 'phoneTabs', id: 'phoneTabs (hidden focus)', fault: 'the same on a phone',
    file: KITCSS, edit: swap('.kit-bar-held .kit-top { top: 0; }', ''),
    views: both(360, 740, 'default') },
  { check: 'bottomBar', fault: 'the bottom bar is 93 px high (more than 80)',
    edit: css('.v4-bottom{padding-top:24px;padding-bottom:24px}'),
    views: [view(360, 740, 'default', 'en'), view(768, 1024, 'default', 'ru')] },
  { check: 'targets', fault: 'the Remove buttons of the split are 43 px high',
    edit: css('#f-split td.act .btn{height:43px;min-height:43px}'),
    views: [view(360, 740, 'default', 'ru'), view(1280, 800, 'tab-split', 'en')] },
  { check: 'textSize', fault: 'the small note under the split is 10.5 px',
    edit: css('#f-split .note{font-size:10.5px}'),
    views: [view(390, 844, 'default', 'en'), view(1280, 800, 'tab-split', 'ru')] },
  { check: 'contrast', fault: 'every second row of the lines table is left white',
    file: KITCSS, edit: swap(':where(.v4) .tbl tbody tr:nth-child(even) { background: #EEF1F7; }', ':where(.v4) .tbl:not(.ln) tbody tr:nth-child(even) { background: #EEF1F7; }'),
    views: [view(360, 740, 'tab-lines', 'en'), view(1280, 800, 'default', 'ru')] },
  { check: 'contrast', id: 'contrast (white frame)', fault: 'the frames are drawn white on white (their border is white)',
    file: KITCSS, edit: swap('border: 1px solid #8FA8CC; border-top: 3px solid #082966; }', 'border: 1px solid #FFFFFF; border-top: 3px solid #082966; }'),
    views: both(1280, 800, 'default') },
  { check: 'contrast', id: 'contrast (one white frame)', fault: 'one frame of several, Notes, is drawn white on white',
    edit: css('#f-notes{border-right-color:#FFFFFF;border-bottom-color:#FFFFFF;border-left-color:#FFFFFF}'),
    views: both(1280, 800, 'default') },
  { check: 'contrast', id: 'contrast (table head)', fault: 'the table heads are not filled with mist',
    file: KITCSS, edit: swap('padding: 12px; background: #D3DCE9; color: #001A4A;', 'padding: 12px; background: transparent; color: #001A4A;'),
    views: both(1280, 800, 'default') },
  { check: 'contrast', id: 'contrast (total rule)', fault: 'the total row has a 1 px mist rule instead of the 2 px navy rule',
    file: KITCSS, edit: swap('color: #001A4A; border-top: 2px solid #082966;', 'color: #001A4A; border-top: 1px solid #D3DCE9;'),
    views: both(1280, 800, 'default') },
  { check: 'matrix', fault: 'a cell without the right is not hatched (plain white)',
    file: KITCSS, edit: swap(':where(.v4) .tbl td.nr, :where(.v4) .tbl-key .nr { background:', ':where(.v4) .tbl-key .nr { background:'),
    views: [view(390, 844, 'tab-matrix', 'ru'), view(1280, 800, 'default', 'en')] },
  { check: 'matrix', id: 'matrix (key hidden)', fault: 'the key under the matrix is hidden',
    edit: css('#mkey{display:none}'),
    views: both(1280, 800, 'default') },
  { check: 'rowHeight', fault: 'the rows of a whole table are 40 px high',
    file: KITCSS, edit: (text) => swap('td { padding: 12px; border-bottom: 1px solid #D3DCE9;', 'td { padding: 8px 12px; line-height: 22px; border-bottom: 1px solid #D3DCE9;')(swap(':where(.v4) .tbl tbody tr { height: 48px; }', ':where(.v4) .tbl tbody tr { height: 40px; }')(text)),
    views: [view(1024, 768, 'tab-lines', 'en'), view(1280, 800, 'default', 'ru')] },
  { check: 'folded', fault: 'in the folded split, the target field sits 2 px lower than the share field',
    edit: css('.sp td:nth-of-type(2) input{position:relative;top:2px}'),
    views: [view(360, 740, 'default', 'en'), view(390, 844, 'tab-split', 'ru')] },
  { check: 'foldPoints', fault: 'the latest-entries table folds at 480 px of frame width instead of 520 (still whole at 500)',
    edit: swap("kitFold('le', 520", "kitFold('le', 480"),
    views: [view(390, 844, 'default', 'ru'), view(1280, 800, 'default', 'en')] },
  { check: 'foldPoints', id: 'foldPoints (clipped)', fault: 'the latest-entries table is at least 530 px wide, so it is clipped at the limit plus one (521 px; on the page itself its frame is wider)',
    edit: css('html .tbl.le{min-width:530px}'),
    views: both(1280, 800, 'default') },
  { check: 'foldPoints', id: 'foldPoints (by the window)', fault: 'a table folds by the width of the window, not of its frame (whole in a narrow frame on a wide screen)',
    file: FOLD, edit: swap("'@container kit-frame (max-width: '", "'@media (max-width: '"),
    views: both(1280, 800, 'default') },
  { check: 'matrix', id: 'matrix (words)', fault: 'in the folded block a cell without the right carries no words',
    file: FOLD, edit: swap("t + ' td.nr .w { display: inline; font-size: 13px; }',", ''),
    views: both(390, 844, 'tab-matrix') },
  { check: 'matrix', id: 'matrix (column lines)', fault: 'the matrix has no column lines',
    file: KITCSS, edit: swap(':where(.v4) .tbl-matrix :is(th, td) { border-left: 1px solid #D3DCE9; }', ''),
    views: both(1280, 800, 'tab-matrix') },
  { check: 'currency', id: 'currency (in the bar)', fault: 'the menu\'s Currency section is also drawn in the bar',
    file: SHELL, edit: swap("const sw = typeof o.switches === 'function' ? o.switches() : null;\n  if (sw && sw.length) {\n    const box",
      "const sw = typeof o.menuSwitches === 'function' ? [o.menuSwitches()[0].nodes.reduce((g, n) => { g.appendChild(n); return g; }, kitShellEl('span', 'kit-lang'))] : null;\n  if (sw && sw.length) {\n    const box"),
    // a control in the bar that the staff bar does not have is also the bar check's finding
    allowed: [{ check: 'bar', why: 'the bar holds a control it should not' }],
    views: both(1280, 800, 'default') },
  { check: 'menu', id: 'menu (switches after language)', fault: 'the Currency section stands under Language, not above it',
    file: SHELL, edit: swap("  panel.replaceChildren.apply(panel, parts);", "  parts.sort((a, b) => (a.getAttribute('data-part') === 'switches' && b.getAttribute('data-part') === 'lang' ? 1 : 0) - (b.getAttribute('data-part') === 'switches' && a.getAttribute('data-part') === 'lang' ? 1 : 0));\n  panel.replaceChildren.apply(panel, parts);"),
    views: both(1280, 800, 'menu') },
  { check: 'keyboard', id: 'keyboard (tab order)', fault: 'the tabs are reached by Tab in reverse order (positive tabindex, last tab first)',
    edit: swap('</body>', "<script>addEventListener('load',()=>{const t=[...document.querySelectorAll('.kit-tab')];t.forEach((x,i)=>x.tabIndex=t.length-i);});</script></body>"),
    views: both(1280, 800, 'default') },
  { check: 'keyboard', fault: 'the menu button is named "Open" (a screen reader no longer says Menu)',
    edit: swap("bar.id = 'bar';", "bar.id = 'bar'; bar.querySelector('.kit-burger').setAttribute('aria-label', 'Open');"),
    views: [view(360, 740, 'default', 'en'), view(1280, 800, 'default', 'ru')] },
  // VIS-18 (outside review): faults the checks passed before
  { check: 'folded', id: 'folded (hidden field)', fault: 'in the folded split, the share field is hidden (display:none): the block shows the target alone',
    edit: css('html .tbl.sp td:nth-of-type(1) input.n{display:none}'),
    views: [view(390, 844, 'tab-split', 'ru'), view(360, 740, 'default', 'en')] },
  { check: 'contrast', id: 'contrast (cell fill)', fault: 'the cells of every second lines row are painted white over the card row',
    edit: css('html .tbl.ln tbody tr:nth-child(even)>*{background:#fff}'),
    views: [view(1280, 800, 'default', 'en'), view(1280, 800, 'tab-lines', 'ru'), view(360, 740, 'tab-lines', 'en')] },
  { check: 'contrast', id: 'contrast (total hidden)', fault: 'the total row of the lines table is hidden',
    edit: css('html .tbl.ln tfoot{display:none}'),
    views: [view(1280, 800, 'default', 'en'), view(360, 740, 'tab-lines', 'ru')] },
  { check: 'matrix', id: 'matrix (name hidden)', fault: 'the screen-reader words of a cell without the right are hidden (display:none): the cell has no name',
    edit: css('html .mx .nr .sr-only{display:none}'),
    views: [view(1280, 800, 'default', 'en'), view(390, 844, 'tab-matrix', 'ru')] },
  { check: 'mixedFrame', id: 'mixedFrame (second row)', fault: 'a second row of two 180 px areas under Summary and Notes, one framed and one flat',
    edit: swap("'</p><p class=\"note\">' + t.note + '</p></section></div>';\n    // a table with a total",
      "'</p><p class=\"note\">' + t.note + '</p></section><section class=\"frame\" style=\"min-height:180px\"><p>' + t.notesText + '</p></section><div style=\"min-height:180px\"><p>' + t.notesText + '</p></div></div>';\n    // a table with a total"),
    views: both(1280, 800, 'default') },
  { check: 'phoneTabs', id: 'phoneTabs (split tab)', fault: 'on a phone the tab row scrolls away with the page (seen on the Split tab)',
    edit: css('@media (max-width:599px){.kit-top{position:static}}'),
    views: both(390, 844, 'tab-split') },
  { check: 'bottomBar', id: 'bottomBar (undo overlaps)', fault: 'the undo bar sits on the bottom bar (at the very bottom of the window)',
    edit: css('.kit-undo{bottom:0 !important}'),
    views: both(390, 844, 'undo') },
  { check: 'bottomBar', id: 'bottomBar (undo missing)', fault: 'the undo bar does not show after the action',
    edit: css('.kit-undo{display:none !important}'),
    views: [view(390, 844, 'undo', 'en'), view(1280, 800, 'undo', 'ru')] },
  { check: 'bar', id: 'bar (client view)', fault: 'the client-view bar keeps the title on a phone (it should drop it)',
    edit: css('@media (max-width:599px){html .kit-bar.kit-client .kit-tool{display:flex}}'),
    views: both(390, 844, 'client') },
  { check: 'fixture', fault: 'an event is recorded for a cell without the right (Test person B, Delta)',
    edit: swap("[11, '17:10', 'B', 5]", "[11, '17:10', 'B', 3]"),
    views: [view(1280, 800, 'default', 'en'), view(390, 844, 'default', 'ru')] },
  { check: 'fixture', id: 'fixture (latest)', fault: 'Latest entries leaves out the newest event (its rows start at the second newest)',
    edit: swap('ev.filter(allowed).slice(0, 5)', 'ev.filter(allowed).slice(1, 6)'),
    views: both(1280, 800, 'default') }
];

async function main() {
  const t0 = Date.now();
  const counted = S.ORDER;
  // every counted check has its copy, and every copy names a counted check
  const missing = counted.filter(c => !VARIANTS.some(v => v.check === c));
  const stray = VARIANTS.filter(v => !counted.includes(v.check)).map(v => v.check);
  const UNKNOWN = ONLY.filter(n => !counted.includes(n));
  if (UNKNOWN.length) { console.error('v4-proof: unknown check name(s) in ONLY: ' + UNKNOWN.join(', ')); process.exit(1); }
  const fs = require('fs'), path = require('path');
  const text = (rel) => fs.readFileSync(path.join(S.ROOT, rel), 'utf8'), kit = text(S.KIT);
  const chosen = VARIANTS.filter(v => !ONLY.length || ONLY.includes(v.check));

  // the copies, made once (an edit that does not find its place is a failure of that copy)
  const copies = [{ check: '(page as it is)', fault: 'no edit: every check passes in every view used below', file: S.KIT, html: kit, base: true,
    views: dedupe(chosen.flatMap(v => v.views)) }];
  const broken = [];
  for (const v of chosen) {
    try {
      let html = v.edit(v.file ? text(v.file) : kit);
      if (v.extra) html = v.extra(html);
      copies.push(Object.assign({ file: S.KIT }, v, { html }));
    } catch (e) { broken.push({ v, why: e.message }); }
  }

  const browser = await chromium.launch();
  const jobs = [];
  copies.forEach((c, ci) => c.views.forEach((vw, vi) => jobs.push({ ci, vi, vw })));
  const total = jobs.length;
  const results = copies.map(c => c.views.map(() => null));
  const worker = async () => {
    for (;;) {
      const j = jobs.shift();
      if (!j) break;
      const c = copies[j.ci];
      // one context per view, so the route serves this copy's text for the address of the file it changes
      const ctx = await S.newContext(browser);
      await S.serveRepo(ctx, (rel) => (rel === c.file ? c.html : null));
      results[j.ci][j.vi] = await S.runView(ctx, { url: URL, w: j.vw.w, h: j.vw.h, st: S.state(j.vw.st), lang: j.vw.lang });
      await ctx.close();
    }
  };
  await Promise.all(Array.from({ length: Math.min(JOBS, total) }, worker));
  await browser.close();

  let pass = 0, fail = 0;
  const name = (vw) => vw.w + 'x' + vw.h + ' ' + vw.st + ' ' + vw.lang;
  copies.forEach((c, ci) => {
    const allowed = new Map((c.allowed || []).map(a => [a.check, a.why]));
    const ownMissed = [], others = new Map(), allowedSeen = new Map(), notRun = [];
    c.views.forEach((vw, vi) => {
      const r = results[ci][vi];
      if (!c.base) {
        if (!(c.check in r)) notRun.push(name(vw));
        else if (!r[c.check].length) ownMissed.push(name(vw));
      }
      for (const [k, list] of Object.entries(r)) {
        if (k === c.check || !list.length) continue;
        const into = allowed.has(k) ? allowedSeen : others;
        if (!into.has(k)) into.set(k, []);
        list.forEach(x => into.get(k).push(name(vw) + '  ' + x.selector + ': ' + x.detail));
      }
    });
    const ok = !ownMissed.length && !notRun.length && !others.size;
    if (ok) pass++; else fail++;
    const own = c.base ? 'own check: none' : 'own check failed: ' + (ownMissed.length || notRun.length ? 'no' + (ownMissed.length ? ' (clean in ' + ownMissed.join(', ') + ')' : '') + (notRun.length ? ' (not run in ' + notRun.join(', ') + ')' : '') : 'yes');
    console.log((ok ? 'PASS ' : 'FAIL ') + (c.id || c.check) + ': ' + c.fault + ' — ' + own + '; other checks failing: ' + (others.size ? Array.from(others.keys()).join(', ') : 'none') +
      (allowedSeen.size ? '; allowed neighbours failing: ' + Array.from(allowedSeen.keys()).join(', ') : '') + '  [' + c.views.map(name).join(' | ') + ']');
    const show = (map) => { for (const [k, l] of map) { l.slice(0, VERBOSE ? 1e9 : 3).forEach(x => console.log('       ' + k + ': ' + x)); if (!VERBOSE && l.length > 3) console.log('       ' + k + ': … and ' + (l.length - 3) + ' more'); } };
    show(others);
    if (VERBOSE && !c.base) {
      c.views.forEach((vw, vi) => (results[ci][vi][c.check] || []).forEach(x => console.log('       own ' + name(vw) + '  ' + x.selector + ': ' + x.detail)));
      show(allowedSeen);
    }
    for (const [k, why] of allowed) if (allowedSeen.has(k)) console.log('       allowed ' + k + ': ' + why);
  });
  for (const b of broken) { fail++; console.log('FAIL ' + (b.v.id || b.v.check) + ': ' + b.v.fault + ' — the broken copy could not be made: ' + b.why); }
  if (!ONLY.length) {
    for (const m of missing) { fail++; console.log('FAIL ' + m + ': no broken copy for this counted check'); }
    for (const s of stray) { fail++; console.log('FAIL ' + s + ': a broken copy for a check the sweep does not count'); }
  }
  console.log('v4-proof: ' + (copies.length - 1 + broken.length) + ' broken copies for ' + counted.length + ' counted checks, ' + total + ' views in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
function dedupe(views) {
  const seen = new Set();
  return views.filter(v => { const k = v.w + 'x' + v.h + v.st + v.lang; if (seen.has(k)) return false; seen.add(k); return true; });
}
if (require.main === module) main().catch((e) => { console.error(e); console.log('0 passed, 1 failed'); process.exit(1); });
module.exports = { VARIANTS };
