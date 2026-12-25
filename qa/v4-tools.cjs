// The tool assertion sets of guideline v4, section 8 (wave 6, slice 6.1, task 6.1-5; qa/lib/v4checks.cjs TOOL_SETS),
// proved on small invented copies of the R15 screens under qa/fixtures/v4/. Live tools are not checked here: each set
// is switched off until its own step (V2 to V5), and this suite gives the step flag explicitly, for the proof only. From
// its step a tool's sets run on the real page in qa/v4-shell.cjs, which also proves, on changed copies, the assertions
// that have no fixture here (the Catalogue's scope row and client view, Inventory's row groups, the CRM's, the till's, Performance's and
// Tasks', Home's, and of Access a name being changed, an unread notice and the cells without a right).
//  1. Every set refuses to run without the step flag, and with a flag before its step; it runs with its own step.
//  2. The sets proved now pass on their fixtures, in English and Russian, on both sides of each width they name:
//     Catalogue column counts, and the Access fold points (People and Rights 720, Devices 1000, Logins 900 and 520 on
//     the frame's inner width, Latest sign-ins beside the matrix from 1800).
//  3. Each proved assertion fails on a broken copy of its fixture (made at run time by one edit, served under the
//     fixture's own address), and no other assertion of the set fails on that copy.
// Prints one line per case, the sets and which are proved, then one total line ("N passed, M failed", read by
// qa/run-all.sh); exits non-zero on any failure. Run from anywhere:  node qa/v4-tools.cjs   (V4_JOBS=n, default 4)
'use strict';
const { chromium } = require('playwright');
const S = require('./lib/v4sweep.cjs');
const V4 = require('./lib/v4checks.cjs');

const JOBS = Math.max(1, Number(process.env.V4_JOBS) || 4);
const FIX = 'qa/fixtures/v4/';
const swap = (from, to) => (html) => {
  const n = html.split(from).length - 1;
  if (n !== 1) throw new Error('the edit expects ' + JSON.stringify(from.slice(0, 60)) + ' once; found ' + n);
  return html.replace(from, () => to);
};
// the guideline's numbers, as the library holds them
const data = (set, id) => V4.TOOL_SETS[set].assertions.find(a => a.id === id).data;
const LOGINS = data('accessLogins', 'folds');

// The fixtures, what they are expected to hold, the widths they are run at (both sides of each width the set names,
// and a phone, a tablet and a desktop), the assertions the fixture is for (only; none named: all), and the broken copies: each breaks one assertion at the widths given.
const CASES = [
  { set: 'catalogue', only: ['columns'], page: FIX + 'catalogue.html', exp: { catalogue: { grid: '.grid', item: '.grid > .card' } },
    widths: [360, 390, 599, 600, 768, 999, 1000, 1099, 1100, 1101, 1280, 1499, 1500, 1849, 1850, 1920],
    broken: [
      { assertion: 'columns', fault: '3 columns at 1100 (the 4-column rule starts at 1101)', edit: swap('@media (min-width:1100px)', '@media (min-width:1101px)'), widths: [1100] },
      { assertion: 'columns', fault: '2 columns at 1000 (the 2-column rule runs to 1000)', edit: swap('@media (max-width:999px)', '@media (max-width:1000px)'), widths: [1000] },
      { assertion: 'columns', fault: '4 columns at 1500 (the 5-column rule starts at 1501)', edit: swap('@media (min-width:1500px)', '@media (min-width:1501px)'), widths: [1500] },
      { assertion: 'columns', fault: '6 columns at 1849 (the 6-column rule starts at 1849)', edit: swap('@media (min-width:1850px)', '@media (min-width:1849px)'), widths: [1849] }] },
  { set: 'accessPeople', page: FIX + 'access-people.html', exp: { access: { picker: '.pick', list: '.who', detail: '.one' } },
    widths: [360, 599, 600, 719, 720, 721, 768, 1280],
    broken: [
      { assertion: 'picker', fault: 'the picker still replaces the list at 720', edit: swap('@media (max-width:719px)', '@media (max-width:720px)'), widths: [720] },
      { assertion: 'picker', fault: 'the list shows at 719 (no picker)', edit: swap('@media (max-width:719px)', '@media (max-width:718px)'), widths: [719] }] },
  { set: 'accessDevices', only: ['folds'], page: FIX + 'access-devices.html', exp: { access: { folds: [{ id: 'devices', table: '.tbl.dv', frame: '#f-devices' }] } },
    widths: [360, 768, 1024, 1100, 1280, 1850],
    broken: [
      { assertion: 'folds', fault: 'the devices table folds at 1040 px of frame width (folded at 1001)', edit: swap("kitFold('dv', 1000", "kitFold('dv', 1040"), widths: [1280] },
      { assertion: 'folds', fault: 'the devices table folds at 960 px of frame width (whole at 1000)', edit: swap("kitFold('dv', 1000", "kitFold('dv', 960"), widths: [360] }] },
  // the folds assertion is given no `beside` pair here: "the matrix whole while Latest sign-ins is beside it" is the
  // beside assertion's own (section 8, Access Logins), so a matrix that folds beside it fails that one only
  { set: 'accessLogins', only: ['folds', 'beside'], page: FIX + 'access-logins.html',
    exp: { access: { folds: [{ id: 'matrix', table: '.tbl.us', frame: '#f-logins' }, { id: 'latest', table: '.tbl.rc', frame: '#f-latest', limit: LOGINS.latest }],
      matrixFrame: '#f-logins', matrixTable: '.tbl.us', latest: '#f-latest' } },
    widths: [360, 768, 1024, 1280, 1799, 1800, 1850],
    broken: [
      { assertion: 'folds', fault: 'the matrix folds at 880 px of frame width (whole at 900)', edit: swap("kitFold('us', 900", "kitFold('us', 880"), widths: [360, 1280] },
      { assertion: 'folds', fault: 'Latest sign-ins folds at 560 px of frame width (folded at 521)', edit: swap("kitFold('rc', 520", "kitFold('rc', 560"), widths: [1280] },
      { assertion: 'beside', fault: 'Latest sign-ins stands beside the matrix from 1700 (beside at 1799)', edit: swap('@media (min-width:1800px)', '@media (min-width:1700px)'), widths: [1799] },
      { assertion: 'beside', fault: 'Latest sign-ins stays below the matrix at 1800', edit: swap('@media (min-width:1800px)', '@media (min-width:1801px)'), widths: [1800] },
      { assertion: 'beside', fault: 'beside from 1800 the matrix gets the narrower column and folds', edit: swap('grid-template-columns:minmax(0,2.2fr) minmax(0,1fr)', 'grid-template-columns:minmax(0,1fr) minmax(0,2.2fr)'), widths: [1800, 1850] }] }
];

async function main() {
  const t0 = Date.now();
  const fs = require('fs'), path = require('path');
  let pass = 0, fail = 0;
  const line = (ok, text) => { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + text); };

  // 1. switched off until each step: refused with no flag and with the step before; runs with its own step
  const env = process.env.V4_STEP;
  delete process.env.V4_STEP;
  for (const [name, set] of Object.entries(V4.TOOL_SETS)) {
    const refused = (opts) => { try { V4.toolSet(name, opts); return false; } catch (e) { return /switched off/.test(e.message); } };
    if (set.step === 'V0') { line(false, 'set ' + name + ': step V0 cannot be switched off'); continue; }
    const before = V4.STEPS[V4.STEPS.indexOf(set.step) - 1];
    let runs = false; try { runs = V4.toolSet(name, { step: set.step }) === set; } catch (e) { runs = false; }
    let asyncRefused = false; try { await V4.runToolSet(name, null, {}, {}); } catch (e) { asyncRefused = /switched off/.test(e.message); }
    const proved = set.assertions.filter(a => a.run).map(a => a.id), not = set.assertions.filter(a => !a.run).map(a => a.id);
    line(refused(undefined) && refused({ step: before }) && asyncRefused && runs,
      'set ' + name + ' (' + set.title + ', step ' + set.step + '): refused with no flag and with ' + before + ', runs with ' + set.step +
      ' — proved: ' + (proved.join(', ') || 'none') + '; not proved yet: ' + (not.join(', ') || 'none'));
  }
  process.env.V4_STEP = 'V2';
  let envRuns = false, envRefuses = false;
  try { envRuns = !!V4.toolSet('catalogue'); } catch (e) { envRuns = false; }
  try { V4.toolSet('crm'); } catch (e) { envRefuses = /switched off/.test(e.message); }
  line(envRuns && envRefuses, 'the environment flag: V4_STEP=V2 switches on Catalogue (V2) and not CRM (V4a)');
  if (env === undefined) delete process.env.V4_STEP; else process.env.V4_STEP = env;

  // 1b. an empty or incomplete fold configuration never passes on nothing (VIS-18 F7): each expected fold id without
  // a spec is reported as missing configuration, with the guideline's limit; nothing is measured, so no page is needed
  // (and so with what the other assertions of Access look at)
  for (const [name, cfg, want, id = 'folds'] of [
    ['accessDevices', {}, [/missing configuration for fold "devices" \(guideline limit 1000 px\)/]],
    ['accessLogins', {}, [/missing configuration for fold "matrix" \(guideline limit 900 px\)/, /missing configuration for fold "latest" \(guideline limit 520 px\)/]],
    ['accessLogins', { access: { folds: [{ id: 'matrix', table: '.tbl.us' }] } }, [/missing configuration for fold "matrix"/, /missing configuration for fold "latest"/]],
    ['accessDevices', {}, [/missing configuration/], 'rename'], ['accessNotices', {}, [/missing configuration/], 'unreadRow'], ['accessLogins', {}, [/missing configuration/], 'denied']]) {
    let res = null, err = null;
    try { res = await V4.runToolSet(name, null, cfg, { step: 'V5', only: [id] }); } catch (e) { err = e.message.split('\n')[0]; }
    const got = res ? res.findings.map(x => x.detail) : [];
    const ok = !err && got.length === want.length && want.every(re => got.some(d => re.test(d))) && res.findings.every(x => x.check === name + '.' + id);
    line(ok, 'set ' + name + ' ' + id + ' with configuration ' + JSON.stringify(cfg) + ': ' + (err ? 'threw: ' + err : got.length + ' finding(s): ' + got.join(' / ')));
  }

  // 2 and 3, in the browser
  const jobs = [];
  for (const c of CASES) {
    const html = fs.readFileSync(path.join(S.ROOT, c.page), 'utf8');
    for (const w of c.widths) for (const lang of S.LANGS) jobs.push({ c, w, lang, html: null, label: c.set + ' as it is' });
    for (const b of c.broken) {
      let copy = null, why = null;
      try { copy = b.edit(html); } catch (e) { why = e.message; }
      if (!copy) { line(false, c.set + ' broken copy "' + b.fault + '": could not be made: ' + why); continue; }
      for (const w of b.widths) for (const lang of S.LANGS) jobs.push({ c, b, w, lang, html: copy });
    }
  }
  const total = jobs.length;
  const browser = await chromium.launch();
  const worker = async () => {
    for (;;) {
      const j = jobs.shift();
      if (!j) break;
      const ctx = await S.newContext(browser);
      await S.serveRepo(ctx, (rel) => (j.html && rel === j.c.page ? j.html : null));
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('response', (r) => { if (r.status() >= 400) errors.push('response ' + r.status() + ' for ' + r.url()); });
      page.on('requestfailed', (r) => errors.push('request failed for ' + r.url()));
      await page.setViewportSize({ width: j.w, height: S.height(j.w) });
      page.setDefaultTimeout(5000);
      try {
        await page.goto(S.BASE + j.c.page + (j.lang === 'ru' ? '?lang=ru' : ''));
        await page.waitForSelector('main *');
        // the step flag, given explicitly: this is the proof on a fixture, not a live tool
        j.res = await V4.runToolSet(j.c.set, page, j.c.exp, { step: V4.TOOL_SETS[j.c.set].step, allowNotProved: true, only: j.c.only });
      } catch (e) { j.res = { findings: [{ check: j.c.set, selector: '-', detail: 'did not run to the end: ' + e.message.split('\n')[0] }], notProved: [] }; }
      j.errors = errors;
      await ctx.close();
      done.push(j);
    }
  };
  const done = [];
  await Promise.all(Array.from({ length: Math.min(JOBS, total) }, worker));
  // a limit configured other than the guideline's is a finding, even where the page folds at that other limit
  {
    const ctx = await S.newContext(browser);
    await S.serveRepo(ctx, (rel, text) => (rel === FIX + 'access-devices.html' ? text.replace("kitFold('dv', 1000", "kitFold('dv', 960") : null));
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    let got = [], err = null;
    try {
      await page.goto(S.BASE + FIX + 'access-devices.html');
      await page.waitForSelector('main *');
      got = (await V4.runToolSet('accessDevices', page, { access: { folds: [{ id: 'devices', table: '.tbl.dv', frame: '#f-devices', limit: 960 }] } }, { step: 'V5', only: ['folds'] })).findings.map(x => x.detail);
    } catch (e) { err = e.message.split('\n')[0]; }
    await ctx.close();
    line(!err && got.some(d => /configured at 960 px; the guideline says 1000/.test(d)),
      'set accessDevices folds configured at 960 on a copy that folds at 960: ' + (err ? 'threw: ' + err : got.length + ' finding(s): ' + got.slice(0, 3).join(' / ')));
  }
  // the bottom bar's rows and height are configuration (section 4, rule 7): a two-row bar of at most 120 px fails the
  // default (one row, 80 px) and passes { rows: 2, maxH: 120, safeArea: true }, the Cash Registry sale's exception (V3)
  {
    const ctx = await S.newContext(browser);
    await S.serveRepo(ctx, (rel, text) => (rel === S.KIT ? text.replace('</head>', '<style>.v4-bottom{flex-wrap:wrap;padding-top:8px;padding-bottom:8px;row-gap:4px}.v4-bottom .sum{flex:1 1 100%}</style></head>') : null));
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    let dflt = [], sale = [], err = null;
    try {
      await page.goto(S.BASE + S.KIT);
      await page.waitForSelector('header.kit-head [data-part]');
      const exp = S.expFor('en', S.state('default'));
      dflt = (await V4.bottomBar(page, exp)).map(x => x.detail);
      sale = (await V4.bottomBar(page, Object.assign({}, exp, { bottomBar: Object.assign({}, exp.bottomBar, { rows: 2, maxH: 120, safeArea: true }) }))).map(x => x.detail);
    } catch (e) { err = e.message.split('\n')[0]; }
    await ctx.close();
    line(!err && dflt.some(d => /^not one row/.test(d)) && dflt.some(d => /px high; at most 80$/.test(d)) && !sale.length,
      'bottomBar configuration: a two-row bar fails the default (' + (err || dflt.map(d => d.slice(0, 40)).join(' / ')) + ') and passes rows 2, maxH 120 with the safe area (' + (sale.length ? sale.join(' / ') : 'clean') + ')');
  }
  await browser.close();

  const key = (j) => j.w + ' ' + j.lang;
  for (const c of CASES) {
    // the fixture as it is: every proved assertion passes in every view, and the page has no errors
    const mine = done.filter(j => j.c === c && !j.b).sort((a, b) => a.w - b.w || a.lang.localeCompare(b.lang));
    const bad = mine.filter(j => j.res.findings.length || j.errors.length);
    line(!bad.length && mine.length === c.widths.length * S.LANGS.length, c.set + ' on ' + c.page + ': ' + (mine.length - bad.length) + ' of ' + mine.length + ' views clean at ' + c.widths.join(', ') + ' (EN, RU)');
    bad.forEach(j => j.res.findings.concat(j.errors.map(m => ({ check: 'pageErrors', selector: 'page', detail: m }))).slice(0, 4)
      .forEach(x => console.log('       ' + key(j) + '  ' + x.check + '  ' + x.selector + ': ' + x.detail)));
    // each broken copy: its own assertion fails in every view, no other assertion of the set fails, no page errors
    for (const b of c.broken) {
      const vs = done.filter(j => j.b === b);
      if (!vs.length) { line(false, c.set + ' broken copy, ' + b.fault + ': no views'); continue; }
      const own = c.set + '.' + b.assertion;
      const missed = vs.filter(j => !j.res.findings.some(x => x.check === own)).map(key);
      const others = new Set(), msgs = [];
      vs.forEach(j => {
        j.res.findings.filter(x => x.check !== own).forEach(x => { others.add(x.check); msgs.push(key(j) + '  ' + x.check + '  ' + x.selector + ': ' + x.detail); });
        j.errors.forEach(m => { others.add('pageErrors'); msgs.push(key(j) + '  pageErrors: ' + m); });
      });
      const first = vs.map(j => j.res.findings.find(x => x.check === own)).find(Boolean);
      line(!missed.length && !others.size, c.set + ' broken copy, ' + b.fault + ' — own assertion (' + b.assertion + ') failed: ' + (missed.length ? 'no (clean at ' + missed.join(', ') + ')' : 'yes') +
        '; other assertions failing: ' + (others.size ? Array.from(others).join(', ') : 'none') + (first ? '  [' + first.selector + ': ' + first.detail + ']' : ''));
      msgs.slice(0, 4).forEach(m => console.log('       ' + m));
    }
  }
  console.log('v4-tools: ' + Object.keys(V4.TOOL_SETS).length + ' tool sets (' + CASES.length + ' with a fixture here), ' + total + ' views in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); console.log('0 passed, 1 failed'); process.exit(1); });
