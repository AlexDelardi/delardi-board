// The v4 sweep (wave 6, slice 6.1, task 6.1-3): every shared assertion of guideline v4, section 8 (qa/lib/v4checks.cjs)
// on the model page (qa/fixtures/v4/kit.html), at every width of section 8, in every state, in English and Russian.
// The page is served from the repository under a made-up address, as in qa/shell.cjs; it holds invented data only.
// Prints one line per check (views passed, views failed) with the first findings under a failing one, then one total
// line; exits non-zero on any finding. pageErrors counts script errors, responses with status 400 or over and failed
// requests; fixture checks that the page's invented data agree with each other (qa/lib/v4sweep.cjs).
// Run from anywhere:  node qa/v4-kit.cjs            the full sweep (qa/run-all.sh runs this)
//                     node qa/v4-kit.cjs --fast     the 8 main widths only (or V4_FAST=1), for daily building
// Options: ONLY=name,name runs those checks only (an unknown name stops the run); V4_JOBS=n pages at once (default 4); V4_PAGE=path another page
// (relative to the repository, for a broken copy).
'use strict';
const { chromium } = require('playwright');
const S = require('./lib/v4sweep.cjs');

const PAGE = S.BASE + (process.env.V4_PAGE || S.KIT);
const FAST = process.argv.includes('--fast') || process.env.V4_FAST === '1';
const JOBS = Math.max(1, Number(process.env.V4_JOBS) || 4);
const ONLY = (process.env.ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
// The sizes, states, languages, what each state holds and which checks run in it: qa/lib/v4sweep.cjs (shared with
// qa/v4-proof.cjs).
const SIZES = S.sizes(FAST), STATES = S.STATES, LANGS = S.LANGS, ORDER = S.ORDER;
const UNKNOWN = ONLY.filter(n => !ORDER.includes(n));
if (UNKNOWN.length) { console.error('v4-kit: unknown check name(s) in ONLY: ' + UNKNOWN.join(', ') + '. Known: ' + ORDER.join(', ')); process.exit(1); }

async function main() {
  const t0 = Date.now();
  const browser = await chromium.launch();
  const stats = {};
  for (const c of ORDER) stats[c] = { views: 0, failed: 0, findings: [] };
  const jobs = [];
  for (const [w, h] of SIZES) for (const s of STATES) for (const lang of LANGS) jobs.push({ w, h, s, lang });

  const worker = async () => {
    const ctx = await S.newContext(browser);
    await S.serveRepo(ctx);
    for (;;) {
      const j = jobs.shift();
      if (!j) break;
      const view = j.w + 'x' + j.h + ' ' + j.s.name + ' ' + j.lang;
      const res = await S.runView(ctx, { url: PAGE, w: j.w, h: j.h, st: j.s, lang: j.lang, only: ONLY });
      for (const name of Object.keys(res)) {
        const st = stats[name], list = res[name];
        st.views++;
        if (list.length) { st.failed++; list.forEach(x => st.findings.push(view + '  ' + x.selector + ': ' + x.detail)); }
      }
    }
    await ctx.close();
  };
  const total = jobs.length;
  await Promise.all(Array.from({ length: Math.min(JOBS, total) }, worker));
  await browser.close();

  let pass = 0, fail = 0;
  for (const name of ORDER) {
    const st = stats[name];
    if (!st.views) continue;
    pass += st.views - st.failed; fail += st.failed;
    console.log((st.failed ? 'FAIL ' : 'PASS ') + name + ': ' + (st.views - st.failed) + ' of ' + st.views + ' views clean' + (st.failed ? ', ' + st.findings.length + ' findings' : ''));
    st.findings.slice(0, 8).forEach(x => console.log('       ' + x));
    if (st.findings.length > 8) console.log('       … and ' + (st.findings.length - 8) + ' more');
  }
  console.log('v4-kit' + (FAST ? ' (fast)' : '') + ': ' + SIZES.length + ' sizes × ' + STATES.length + ' states × ' + LANGS.length + ' languages = ' + total + ' views in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); console.log('0 passed, 1 failed'); process.exit(1); });
