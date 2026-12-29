// Screens and dialogs of the till that take a few steps to reach, on the invented data of qa/mock.js, in the shape of a
// state of qa/lib/v4tools.cjs ({ name, here, hash, tab, act, prep?, pass?, kind?, scope? }): its open(browser,
// { tool: "registry", state, lang, w, h }) takes one of these as it is, and the v4 suite takes every one from here.
// The suite reaches each of them too (shell.js, "states").
// here: what only this state draws (all of them). tab: the tab that is marked. kind "panel": something open over the page,
// scope: that thing. few: opened at the main sizes only (qa/lib/v4shell.cjs FEW). refuses: the server refuses the post,
// so its answer of 409 is not an error of the page.
"use strict";
const { fakeCamera } = require("./lib");

const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => (page) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error("no " + s + " to click"); n.click(); }, sel);
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };

// a sale of two pieces, walk-in, on to the payment, the review and a refused post
const scan = (code) => async (page) => {
  const n = await page.locator('#lines .line').count();
  await page.fill('#q', code);
  await page.press('#q', 'Enter');
  await page.waitForFunction((n) => document.querySelectorAll('#lines .line').length === n + 1, n);
};
const sale = steps(scan('2000000000031'), scan('2000000000048'), async (page) => { await page.selectOption('#seller', 'Zz Rep A.'); await page.click('#walk-in'); });
const pay = steps(sale, click('#to-pay'), wait('#screen-pay'), click('#add-cash'), wait('.pay-row input.amt'), async (page) => {
  await page.fill('.pay-row input.amt', '276 500 000');
  await page.dispatchEvent('.pay-row input.amt', 'change');
});
const review = steps(pay, async (page) => { await page.click('#to-review'); }, wait('#screen-review'));
const refused = steps(review, async (page, m) => { m.sellBehind('ZZ.00.30001'); await page.click('#post'); }, wait('#post-outcome.refused'));

const live = (m) => m.switchModeBehind('live');
const answer = (r, status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
// step A: a sale sent without a posting reference, to the service of before it
const failPost = (how) => async (page, m) => {
  await page.route('**/functions/v1/sales-api', async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    if (b.action === 'post_once') return answer(r, 400, { error: 'Unknown action: post_once' });
    if (b.action !== 'post') return r.fallback();
    if (how === 'hang') return;                                   // never answered
    if (how === 'posted500') m.handle(b);
    return answer(r, 500, { error: 'boom' });
  });
};
// with a posting reference: the post is lost, and the question about it is answered, hangs or is lost
const lostPost = (check) => async (page) => {
  await page.route('**/functions/v1/sales-api', async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    if (b.action === 'post_once') return answer(r, 500, { error: 'boom' });
    if (b.action !== 'post_check' || check === 'pass') return r.fallback();
    if (check === 'hang') return;                                 // never answered
    return answer(r, 500, { error: 'boom' });
  });
};
const two = steps(scan('2000000000031'), scan('2000000000048'));
// a discount typed and the field left; the till moves the page to what it asks for 250 ms after that (sale.js asksInSight)
const disc = (v) => async (page) => { const i = page.locator('#lines .line input').first(); await i.fill(v); await i.dispatchEvent('change'); await i.blur(); await page.waitForTimeout(320); };
const post = click('#post');
const typed = (sel, v) => async (page) => { await page.fill(sel, v); };
const goTo = (hash) => (page) => page.evaluate((h) => { location.hash = h; }, hash);
const longSale = steps(scan('2000000000086'), scan('2000000000031'), async (page) => { await page.selectOption('#seller', 'Shared (store)'); });
const unknown = steps(failPost('500'), review, post, wait('#post-outcome.unknown'));
const checked = steps(unknown, wait('#oc-check'), click('#oc-check'), wait('#check-band #oc-verdict'), wait('.tk-row, .tk-pad'));
const draftA = steps(two, async (p) => { await p.selectOption('#seller', 'Zz Rep A.'); }, click('#suspend'), wait('#lines .empty'), scan('2000000000086'), async (p) => { await p.click('#walk-in'); }, click('#suspend'), wait('#lines .empty'));
const findClient = steps(two, click('#find-client'), wait('#client-q'), async (p) => { await p.fill('#client-q', 'Соколов'); }, wait('.cl-row'));
const newForm = steps(two, click('#find-client'), wait('#new-client'), click('#new-client'), wait('#add-name'));

// the pointer goes away after the last click: a row that comes to lie under it would be drawn as hovered
const away = (page) => page.mouse.move(0, 0);
const S = (name, here, act, more) => Object.assign({ name, here, hash: '#/sale', tab: '#/sale', few: true, act: steps(act, away) }, more);
const P = (name, scope, act, more) => S(name, ['#screen-sale', scope], act, Object.assign({ kind: 'panel', scope }, more));

module.exports = [
  // the four on the way to a ticket: the v4 suite takes them through every size
  S('sale', '#lines .line', sale, { few: false }),
  S('pay', '#screen-pay .pay-row', pay, { few: false }),
  S('review', '#screen-review .rv-layout', review, { few: false }),
  S('refused', '#post-outcome.refused', refused, { few: false, refuses: true }),
  // the sale
  S('sale-empty', '#lines .empty', wait('#lines .empty')),
  S('sale-lines', '#lines .line', two),
  S('sale-live', '#lines .line', sale, { prep: live }),
  S('sale-long', '#lines .line', steps(scan('2000000000086'), scan('2000000000079'), scan('2000000000031'), async (p) => { await p.click('#lines .line .l-seller'); await p.selectOption('.l-seller-pick', 'Shared (store)'); })),
  S('sale-seller', '.l-seller-pick:has(option[value="Zz Rep B."]:checked)', steps(sale, async (p) => { await p.locator('.l-seller-pick').first().selectOption('Zz Rep B.'); })),
  S('sale-search', '#sugg .sg', steps(async (p) => { await p.fill('#q', 'mes'); }, wait('#sugg .sg'))),
  S('sale-reason', '#reason-box:not([hidden])', steps(sale, disc('15'))),
  S('sale-over40', '#over40:not([hidden])', steps(sale, disc('45')), { pass: 'rep' }),
  S('sale-badpct', '#lines .line [aria-invalid=true]', steps(sale, disc('abc'))),
  S('sale-newclient', '#client-chip', steps(newForm, async (p) => { await p.fill('#add-name', 'Zz Ян Ли'); await p.click('#addwrap button[type=submit]'); }, wait('#client-chip.new-client'))),
  S('sale-client', '#client-chip', steps(findClient, click('.cl-row'), wait('#use-client'), click('#use-client'), wait('#client-chip'))),
  S('sale-resumed', '.resumed', steps(draftA, click('#suspended'), wait('.draft-resume'), click('.draft-resume'), wait('.resumed'))),
  // what opens over it
  P('p-settotal', '#set-total-box .modal', steps(sale, click('#set-total'), wait('#set-total-in'))),
  P('p-settotal-err', '#set-total-box .modal', steps(sale, click('#set-total'), wait('#set-total-in'), async (p) => { await p.fill('#set-total-in', '999 999 999 999'); await p.click('#set-total-ok'); }, wait('#set-total-err:not([hidden])'))),
  P('p-drafts', '#drafts-panel .modal', steps(draftA, click('#suspended'), wait('.draft-resume'))),
  // the camera's panel, on the pretend camera of qa/lib.js with no QR before it, so it stays open. The page asks for the camera only
  // when Scan is pressed, so it is put in just before that
  P('p-scan', '#scan .modal', steps((p) => p.evaluate(fakeCamera, { mode: 'blank' }), click('#scan-btn'), wait('#scan .scan-square:not([hidden])')), { here: ['#screen-sale', '#scan .modal', '#scan .scan-square'] }),
  P('p-client', '#client-panel .panel', findClient),
  P('p-client-card', '#client-panel .panel', steps(findClient, click('.cl-row'), wait('#use-client'))),
  P('p-newclient', '#addwrap .addbox', newForm),
  P('p-newclient-err', '#addwrap .addbox', steps(newForm, async (p) => { await p.fill('#add-name', 'Я'); await p.click('#addwrap button[type=submit]'); }, wait('#addwrap .form-err'))),
  P('p-onfile', '#on-file .modal', steps(newForm, typed('#add-name', 'Zz Соколова Мария Андреевна'), click('#addwrap button[type=submit]'), wait('#client-chip.new-client'), async (p) => { await p.selectOption('#seller', 'Zz Rep A.'); }, click('#to-pay'), wait('#add-cash'), click('#add-cash'), wait('.pay-row input.amt'), click('#to-review'), wait('#post:not([disabled])'), post, wait('#on-file .modal')), { here: ['#screen-review', '#on-file .on-file-use'], prep: live, refuses: true }),
  // the payment and the outcome of a post
  S('pay-card', '#screen-pay .card-menu', steps(pay, click('#add-card'), wait('.card-menu'))),
  S('pay-empty', '#screen-pay', steps(sale, click('#to-pay'), wait('#screen-pay'))),
  S('refused-price', '#post-outcome.refused', steps(review, async (p, m) => { m.repriceBehind('ZZ.00.30001', 33000000); await p.click('#post'); }, wait('#post-outcome.refused')), { prep: live, refuses: true }),
  S('refused-other', '#post-outcome.refused', steps(pay, typed('#colibri-no', 'C-104240'), click('#to-review'), wait('#post:not([disabled])'), post, wait('#post-outcome.refused')), { prep: live, refuses: true }),
  S('review-long', '#screen-review .rv-layout', steps(longSale, async (p) => { await p.click('#walk-in'); }, click('#to-pay'), wait('#add-cash'), click('#add-cash'), wait('.pay-row input.amt'), typed('#colibri-no', 'C-' + '1049010000'.repeat(4).slice(0, 38)), click('#to-review'), wait('#screen-review .rv-layout'))),
  S('sending', '#post-outcome.sending', steps(failPost('hang'), review, post, wait('#post-outcome.sending')), { prep: live }),
  S('unknown', '#post-outcome.unknown', unknown, { prep: live }),
  S('unknown-train', '#post-outcome.unknown', unknown),
  S('unknown-checked', '#oc-handoff', steps(checked, click('#oc-back'), wait('#oc-handoff')), { prep: live }),
  S('unknown-found', '#oc-match', steps(failPost('posted500'), review, post, wait('#oc-check'), click('#oc-check'), wait('#check-band #oc-verdict'), click('#oc-back'), wait('#post-outcome')), { prep: live }),
  S('ref-asking', '#post-outcome.asking', steps(lostPost('hang'), review, post, wait('#post-outcome.asking')), { prep: live }),
  S('ref-unsure', '#post-outcome.unknown.asking', steps(lostPost('500'), review, post, wait('#post-outcome.unknown.asking #oc-ask')), { prep: live }),
  S('ref-not-posted', '#post-outcome.refused', steps(lostPost('pass'), review, post, wait('#post-outcome.refused')), { prep: live }),
  S('checking', '#check-band', checked, { prep: live, tab: '#/tickets' }),
  S('case-open', '#case-band', steps(checked, click('#oc-back'), wait('#oc-handoff'), click('#oc-handoff'), wait('.kit-confirm .btn.primary, .kit-confirm .btn.danger'), async (p) => { await p.waitForTimeout(500); await p.click('.kit-confirm .btn.primary, .kit-confirm .btn.danger'); }, wait('#case-band .oc-case')), { prep: live }),
  P('p-closecase', '#close-case .modal', steps(checked, click('#oc-back'), wait('#oc-handoff'), click('#oc-handoff'), wait('.kit-confirm .btn.primary, .kit-confirm .btn.danger'), async (p) => { await p.waitForTimeout(500); await p.click('.kit-confirm .btn.primary, .kit-confirm .btn.danger'); }, wait('#case-close'), click('#case-close'), wait('#close-case .modal')), { prep: live }),
  // the receipt, a ticket, Admin
  S('receipt-posted', '#screen-receipt .receipt', steps(review, post, wait('#screen-receipt .receipt')), { prep: live }),
  S('receipt-training', '#screen-receipt .receipt', steps(review, post, wait('#screen-receipt .receipt'))),
  S('ticket-void', '.void-form', steps(wait('#screen-ticket'), wait('#void'), click('#void'), wait('.void-form')), { hash: '#/ticket/30000000-0000-4000-8000-000000000003', tab: '#/tickets' }),
  S('ticket-voided', '#era-reminder', steps(wait('#void'), click('#void'), typed('#void-reason', 'Zz test'), click('#void-go'), wait('.kit-dlg .btn.danger'), async (p) => { await p.waitForTimeout(500); await p.click('.kit-dlg .btn.danger'); }, wait('#era-reminder')), { hash: '#/ticket/30000000-0000-4000-8000-000000000003', tab: '#/tickets' }),
  Object.assign(S('p-void', ['#screen-ticket', '.kit-dlg .btn.danger'], steps(wait('#void'), click('#void'), typed('#void-reason', 'Zz test'), click('#void-go'), wait('.kit-dlg .btn.danger')), { hash: '#/ticket/30000000-0000-4000-8000-000000000003', tab: '#/tickets' }), { kind: 'panel', scope: '.kit-dlg' }),
  S('ticket-receipt', '#screen-ticket .tk-receipt .receipt', steps(wait('#show-receipt'), click('#show-receipt'), wait('.tk-receipt .receipt')), { hash: '#/ticket/30000000-0000-4000-8000-000000000004', tab: '#/tickets' }),
  S('ticket-compare', '#oc-compare .oc-cmp', steps(checked, goTo('#/ticket/30000000-0000-4000-8000-000000000003'), wait('#compare'), click('#compare'), wait('#oc-compare')), { prep: live, tab: '#/tickets' }),
  // names of 120 characters, a Colibri number of 40
  S('tickets-long', '#tk-list .tk-row', wait('#tk-list .tk-row'), { hash: '#/tickets', tab: '#/tickets', prep: (m) => m.longTickets() }),
  S('ticket-long', '#screen-ticket .tl-row', wait('#screen-ticket .tl-row'), { hash: '#/ticket/30000000-0000-4000-8000-000000000104', tab: '#/tickets', prep: (m) => m.longTickets() }),
  S('ticket-colibri', '#screen-ticket .tl-row', wait('#screen-ticket .tl-row'), { hash: '#/ticket/30000000-0000-4000-8000-000000000001', tab: '#/tickets' }),
  S('admin-live', '#screen-admin', wait('#screen-admin'), { hash: '#/admin', tab: '#/admin', prep: live }),
];
