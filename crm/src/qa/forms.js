// The CRM's checks, the forms on the client's page (6.5a, A3): typed text is asked about on every way out of every form,
// and what is wrong stands beside its field, with the cursor there.
// Run by qa/test.js: node qa/test.js forms
const { mock, check, setup, settled, drawerIdle, cardTab, norm, gates, no, cfInfo } = require("./lib");

const DESK = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
const A = "DLD-0001", B = "DLD-0004";
const H = { "Access-Control-Allow-Origin": "*" };
const SAVE = "#drawer form.editor button[type=submit]";
const Q = { en: "Leave without saving?", ru: "Закрыть без сохранения?" };
const TOKEN = () => mock.signIn("demo").token;
const cardOf = (id) => mock.handle({ action: "client", id, token: TOKEN() });
// the writes the stand-in does not know: answered with the record as it is
const PLAIN = ["set_contact", "date_add", "telegram_reject", "missed_status"];

// The page with a hand on the service's answers: st.on(body) gives nothing (answered as usual), { hold: promise } or { answer: [status, data] }.
async function open(browser, phone, ru, pass) {
  const s = await setup(browser, phone ? PHONE : DESK, { ...(phone ? { touch: true } : {}), ...(pass ? { pass } : {}) });
  s.page.setDefaultTimeout(6000);
  const st = { on: null }, calls = [];
  await s.page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: H, body: "ok" });
    const body = JSON.parse(req.postData() || "{}");
    calls.push(body);
    const x = (st.on && st.on(body)) || {};
    if (x.cut) return route.abort();
    const [status, data] = x.answer || (PLAIN.includes(body.action) ? cardOf(body.id) : mock.handle(body));
    if (x.hold) await x.hold;
    await route.fulfill({ status, contentType: "application/json", headers: H, body: JSON.stringify(data) }).catch(() => {});
  });
  await settled(s.page);
  if (ru) { await s.page.evaluate(() => setLang("ru")); await settled(s.page); }
  return { ...s, st, calls };
}
const go = async (page, id) => { await page.evaluate((i) => { openCard(i); }, id); await page.waitForFunction((i) => S.card && S.card.client.client_id === i && !S.popping, id); await drawerIdle(page); };
// a scrim may lie over it: the click goes to the element itself
const tap = (page, sel) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error("not there: " + s); n.click(); }, sel);
const dirty = (page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
const here = (page) => page.evaluate(() => ({ url: location.href, len: history.length, depth: (history.state && history.state.depth) || 0, ov: S.ov.join(), card: S.cardId, tab: S.cardTab, view: S.view, edit: S.edit && S.edit.kind }));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The page's own moment to finish: two frames and whatever was put off to the next turn, and the history at rest.
const calm = async (page) => { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))))); await page.waitForFunction(() => !S.popping); };
// Leave. The kit's confirm takes no click in its first 300 ms (tested in the kit's own suite): its clock is moved past that.
async function yes(page) {
  await page.waitForSelector(".kit-confirm [data-kit-ok]");
  await page.evaluate(() => { const now = performance.now.bind(performance); performance.now = () => now() + 400; });
  await page.click(".kit-confirm [data-kit-ok]"); await page.waitForSelector(".kit-confirm", { state: "detached" });
}
const asked = async (page) => { if (!(await page.waitForSelector(".kit-confirm", { timeout: 700 }).catch(() => null))) return null; return cfInfo(page); };
const isQ = (q) => !!q && q.n === 1 && q.title === Q.en && q.focus;
const quiet = async (page) => { await calm(page); return !(await page.$(".kit-confirm")); };
// Waits until the page is where the way leads; false when it does not get there, or a question stands in the way.
async function arrives(page, went) {
  for (let i = 0; i < 60; i++) { await calm(page); if (went(await here(page))) return quiet(page); await page.waitForTimeout(25); }
  return false;
}
// The pages of one size are used again by the next group (nothing below leaves anything on them but the list): a group that
// failed takes its page with it. from: where this group's calls and errors begin.
const spare = [];
async function withPage(browser, phone, ru, fn) {
  const i = spare.findIndex((x) => x.phone === phone), p = i < 0 ? { phone, ...(await open(browser, phone)) } : spare.splice(i, 1)[0];
  p.st.on = null;
  await reset(p.page);
  await p.page.evaluate((l) => { if (LANG !== l) setLang(l); }, ru ? "ru" : "en"); await settled(p.page);
  const c = p.calls.length, e = p.errors.length;
  try { await fn({ ...p, calls: { get list() { return p.calls.slice(c); } }, errors: { get list() { return p.errors.slice(e); } } }); spare.push(p); }
  catch (x) { await p.ctx.close().catch(() => {}); throw x; }
}
// Several groups side by side, each on its own page; none of them writes to the stand-in.
const lanes = (n, jobs) => Promise.all(Array.from({ length: n }, async () => { while (jobs.length) await jobs.shift()(); }));
// Back to the list, whatever is open; the browser is on All clients
async function reset(page) {
  if (await page.$(".kit-confirm")) await no(page);
  await page.evaluate(() => { if (document.querySelector("#kit-menu")) kitMenuClose(); if (S.edit) S.edit.dropped = true; if (S.cardId) closeCard(); });
  await page.waitForFunction(() => !S.cardId && !S.ov.length && !S.popping);
  await page.evaluate(() => { if (S.view !== "clients") setView("clients"); S.moreOpen = false; });
  await settled(page);
}

// ------------------------------------------------------------------------------------------------ every form
const full = async (page) => { if (!(await page.$("#ov-more"))) await tap(page, "#drawer .ov-more-btn"); await page.waitForSelector("#ov-more"); };
const personal = (key) => async (page) => { await cardTab(page, "overview"); await tap(page, `#drawer [data-act="edit-${key}"]`); };
const text = (sel, extra) => ({
  change: async (page) => { await page.fill(sel, (await page.inputValue(sel)) + extra); await page.focus(sel); },
  value: (page) => page.inputValue(sel).catch(() => null),
  back: async (page) => { const v = await page.inputValue(sel); await page.fill(sel, v.slice(0, v.length - extra.length)); },
});
const box = (sel) => ({
  change: async (page) => tap(page, sel), back: async (page) => tap(page, sel),
  value: (page) => page.$eval(sel, (n) => String(n.type === "checkbox" || n.type === "radio" ? n.checked : n.getAttribute("aria-pressed"))).catch(() => null),
});
const FORMS = {
  about: { open: personal("about"), there: "#pt-text", ...text("#pt-text", " Zz more") },
  address: { open: personal("address"), there: "#pt-text", ...text("#pt-text", ", Zz") },
  sizes: { open: personal("sizes"), there: "#ps-wrist", ...text("#ps-wrist", ".5"), also: [["a ring size", box(".qchip.ring:nth-child(2)")],
    ["the necklace", { change: (p) => p.selectOption("#ps-neck", "50"), back: (p) => p.selectOption("#ps-neck", "45") }], ["the note", text("#ps-note", " Zz")], ["another size", text("#ps-other", "20")]] },
  prefs: { open: personal("prefs"), there: "#pp-fav", ...box('input[name="pp-metal"][value="steel"]'), also: [["a stone taken off", box('input[name="pp-stone"][value="diamonds"]')],
    ["a style", box('input[name="pp-style"][value="modern"]')], ["the brands", text("#pp-fav", ", Zz")], ["the dislikes", text("#pp-dis", " Zz")], ["the note", text("#pp-note", " Zz")]] },
  date: { open: personal("dates"), there: "#pd-label", ...text("#pd-label", "Zz niece"), also: [["the day", text("#pd-date", "12.03")],
    ["what the date is", { change: (p) => p.check('input[name="pd-kind"][value="other"]') }]] },
  contact: { open: async (page) => { await cardTab(page, "overview"); await full(page); await tap(page, "#drawer .contact-sec .aside-btn"); }, there: "#contact-note", ...text("#contact-note", "Zz after 18:00"),
    also: [["do not contact", box("#dnc")], ["referred by", text("#referred-by", "Zz")]] },
  owner: { open: async (page) => { await cardTab(page, "overview"); await full(page); await tap(page, "#drawer #ov-more .inline-btn"); }, there: "#owner-reason", ...text("#owner-reason", "Zz moved"),
    also: [["the owner", { change: (p) => p.selectOption("#owner-new", { index: 1 }), back: (p) => p.selectOption("#owner-new", "") }]] },
  "how do you know": { open: async (page) => { await cardTab(page, "cleanup"); await tap(page, '#drawer button[data-field="name"]'); }, there: "#fe-other",
    change: (page) => page.check('input[name="fe-basis"][value="client"]'), value: (page) => page.$eval('input[name="fe-basis"][value="client"]', (n) => String(n.checked)).catch(() => null) },
};
// every way out: how, and what is true once it was taken (null: it leaves the page, so only the question and Stay are tried)
const menu = async (page, key) => { await tap(page, "header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap(page, `#kit-menu [data-kit-key${key}]`); };
const ways = (form, phone) => [
  ["Escape", (p) => p.keyboard.press("Escape"), (s) => s.card === A && s.ov === "card"],
  ["another tab", (p) => tap(p, '#drawer .card-tab[data-tab="purchases"]'), (s) => s.card === A && s.tab === "purchases" && s.ov === "card"],
  ["another client", (p) => p.evaluate((id) => { openCard(id); }, B), (s) => s.card === B],
  ["the page's Back", (p) => tap(p, "#card-back"), (s) => !s.card && !s.ov],
  ["the browser's Back", (p) => p.goBack().catch(() => {}), (s) => s.card === A && s.ov === "card"],
  ["a section in the menu", (p) => menu(p, '="sec:2"'), (s) => s.view === "insights" && !s.card],
  ["another form", (p) => p.evaluate(() => logContactFromFoot()), (s) => s.edit === "logcontact" && s.ov === "card,edit"],
  ["the wordmark", (p) => tap(p, "header.kit-head .kit-brand"), null],
  ["a tool in the menu", (p) => menu(p, '^="tool:"'), null],
  ["Lock", (p) => (phone ? menu(p, '="lock"') : tap(p, "header.kit-head [data-part=lock]")), null],
  ...(phone ? [["the panel's Close", (p) => tap(p, "#drawer .sheet .close"), (s) => s.card === A && s.ov === "card"], ["a tap beside the panel", (p) => tap(p, "#drawer .sheet-scrim"), (s) => s.card === A && s.ov === "card"]]
    : [["a view tab", (p) => tap(p, '.view-tab[data-view="cockpit"]'), (s) => s.view === "cockpit" && !s.card]]),
  ...(form === "how do you know" ? [] : [["a link on the page", (p) => tap(p, '#drawer [data-act="all-purchases"]'), (s) => s.card === A && s.tab === "purchases" && s.ov === "card"]]),
];
const cancel = (page) => tap(page, "#drawer form.editor .form-actions .btn.subtle");
const waysOut = (browser, name, phone) => withPage(browser, phone, false, async ({ page, calls, errors }) => {
  const F = FORMS[name], P = "forms, " + name + (phone ? " on a phone: " : ": ");
  const there = () => page.waitForSelector("#drawer " + F.there);
  // the form freshly open on A; the page is taken back to the list only when it is somewhere else
  const start = async () => {
    const s = await here(page);
    if (s.card !== A || s.ov !== "card" || s.edit || s.view !== "clients") { await reset(page); await go(page, A); }
    await F.open(page); await there();
  };
  const closed = (s) => s.card === A && s.ov === "card" && !s.edit;
  await start();
  check(P + "opened and not changed is not unsaved", !(await dirty(page)));
  await F.change(page);
  check(P + "changed is unsaved (the browser warns on close)", await dirty(page));
  if (F.back) {
    await F.back(page);
    check(P + "changed back is not unsaved", !(await dirty(page)));
    await cancel(page);
    check(P + "changed back: Cancel closes at once", await arrives(page, closed));
    await start();
  } else { await cancel(page); await arrives(page, closed); await start(); }
  await cancel(page);
  check(P + "Cancel, not changed: goes at once", await arrives(page, closed), JSON.stringify(await here(page)));
  await start(); await F.change(page); await cancel(page);
  check(P + "Cancel, changed: the stated discard, it does not ask and drops it", (await arrives(page, closed)) && !(await dirty(page)) && !(await page.$("#drawer " + F.there)), JSON.stringify(await here(page)));
  for (const [what, x] of F.also || []) {
    await start(); await x.change(page);
    check(P + what + " alone, changed, is unsaved", await dirty(page));
    if (x.back) { await x.back(page); check(P + what + ", changed back, is not", !(await dirty(page))); }
    await cancel(page); await arrives(page, closed);
  }
  for (const [way, how, went] of ways(name, phone)) {
    if (went) {
      await start(); await how(page);
      check(P + way + ", not changed: goes at once", await arrives(page, went), JSON.stringify(await here(page)));
    }
    // the ways that leave the page end with Stay: the form is still open, changed, for the next one
    if (!(await page.$("#drawer " + F.there))) { await start(); await F.change(page); }
    const at = await here(page), typed = await F.value(page);
    await how(page);
    const q = await asked(page);
    check(P + way + ", changed: asks once, with the kit's question", isQ(q), JSON.stringify(q));
    if (!q) { await reset(page); continue; }
    await no(page); await calm(page);
    check(P + way + ": Stay keeps the form, what was changed and the place", (await F.value(page)) === typed && same(await here(page), at) && (await dirty(page)) && !(await gates(page)).length, JSON.stringify([at, await here(page)]));
    if (!went) continue;
    await how(page); if (!(await asked(page))) { check(P + way + ": asks again after Stay", false); await reset(page); continue; }
    await yes(page);
    check(P + way + ": Leave goes there and drops it", (await arrives(page, went)) && !(await dirty(page)) && !(await page.$("#drawer " + F.there)), JSON.stringify(await here(page)));
  }
  check(P + "nothing was saved by any of it", !calls.list.some((c) => ["personal_set", "date_add", "set_contact", "assign_owner", "resolve_field"].includes(c.action)));
  check(P + "no console errors", errors.list.length === 0, errors.list.join(" | "));
});

// ------------------------------------------------------------------------------------------------ what is wrong, and where
// What the message near a field looks like to the person: its words, the field it belongs to, the cursor, the place.
const seen = (page, sel) => page.evaluate((s) => {
  const errs = [...document.querySelectorAll("#drawer .form-err")], n = document.querySelector(s), a = document.activeElement;
  if (!errs.length || !n) return { n: errs.length, field: !!n };
  const m = errs[0], r = m.getBoundingClientRect();
  const group = n.type === "radio" || n.type === "checkbox" ? n.closest("fieldset") : null, f = group || n, q = f.getBoundingClientRect();
  const inSight = (b, own) => { const t = document.elementFromPoint(b.left + Math.min(b.width, 40) / 2, b.top + b.height / 2);
    return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth + 1 && !!t && (own.contains(t) || t.contains(own)); };
  const last = group && group.contains(m) ? m.previousElementSibling.getBoundingClientRect() : q;
  return { n: errs.length, field: true, text: m.textContent, invalid: f.getAttribute("aria-invalid"), tied: !!m.id && (f.getAttribute("aria-describedby") || "").split(" ").includes(m.id),
    focus: group ? group.contains(a) : a === n, gap: Math.round(r.top - last.bottom), inline: r.left < q.right && r.right > q.left,
    msg: inSight(r, m), at: inSight((group ? a : n).getBoundingClientRect(), group ? a.closest("label") || a : n), wide: document.documentElement.scrollWidth <= innerWidth + 1 };
}, sel);
const beside = (s, words) => s.n === 1 && s.text === words && s.invalid === "true" && s.tied && s.focus && s.gap >= 0 && s.gap <= 24 && s.inline && s.msg && s.at && s.wide;
// A message about no field: in sight above the buttons, with the focus, no field marked.
const above = (page) => page.evaluate(() => {
  const errs = [...document.querySelectorAll("#drawer .form-err")], m = errs[0], b = document.querySelector("#drawer form.editor .form-actions");
  if (!m || !b) return { n: errs.length };
  const r = m.getBoundingClientRect(), t = document.elementFromPoint(r.left + 10, r.top + r.height / 2);
  return { n: errs.length, text: m.textContent, focus: document.activeElement === m, msg: r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && !!t && m.contains(t),
    over: Math.round(b.getBoundingClientRect().top - r.bottom), full: !!m.closest(".sheet.full"), marked: document.querySelectorAll("#drawer [aria-invalid]").length };
});
const noField = (s, words) => s.n === 1 && s.text === words && s.focus && s.msg && s.over >= 0 && (s.full || s.over <= 40) && s.marked === 0;

const field = (f) => async (page) => { await cardTab(page, "cleanup"); await tap(page, `#drawer button[data-field="${f}"]`); };
const fillName = async (p, v) => { await p.fill("#fe-other", v); await p.check('input[name="fe-basis"][value="client"]'); };
const NAME = ["Write at least two letters of the name.", "Напишите имя: не меньше двух букв."];
const reason = async (page) => { await cardTab(page, "cleanup"); await tap(page, '#drawer .review [data-act="set-aside"]'); };
const lookup = async (page) => { await cardTab(page, "cleanup"); await tap(page, "#drawer .dups button"); };
const merge = async (page) => { await lookup(page); await page.fill("#lookup-ref", "DLD-0007"); await page.click(SAVE); await page.waitForSelector("#drawer #merge-reason"); };
const log = (p) => p.evaluate(() => logContactFromFoot());
// what the page itself sees: [form, how it opens, what is wrong, the field, the sentence EN, RU]
const WRONG = [
  ["name, empty", field("name"), (p) => fillName(p, ""), "#fe-other", ...NAME],
  ["name, 12", field("name"), (p) => fillName(p, "12"), "#fe-other", ...NAME],
  ["name, one letter", field("name"), (p) => fillName(p, "Я."), "#fe-other", ...NAME],
  ["name, how do you know", field("name"), (p) => p.fill("#fe-other", "Zz Li"), 'input[name="fe-basis"]', "Say how you know.", "Укажите, откуда известно."],
  ["phone, too short", field("phone"), async (p) => { await p.check('input[name="fe-src"][value="value"]'); await p.fill("#fe-other", "12"); }, "#fe-other", "Enter the phone number, for example +998 90 123 45 67.", "Введите номер, например +998 90 123 45 67."],
  ["phone, nothing chosen", async (p) => { await field("phone")(p); await p.evaluate(() => { S.edit.source = ""; renderDrawer(); }); }, () => {}, 'input[name="fe-src"]', "Choose a value.", "Выберите значение."],
  ["gender, empty", field("gender"), (p) => p.selectOption("#fe-other", ""), "#fe-other", "Enter a value.", "Введите значение."],
  ["birth date, half typed", field("dob"), (p) => p.fill("#fe-other", "14.03"), "#fe-other", "Enter the date as dd.mm.yyyy, for example 14.03.1988.", "Введите дату как дд.мм.гггг, например 14.03.1988."],
  ["owner, not chosen", FORMS.owner.open, (p) => p.fill("#owner-reason", "Zz"), "#owner-new", "Choose a current sales rep or the shared list.", "Выберите действующего продавца или общий список."],
  ["contact, no date", log, (p) => p.fill("#ct-on", ""), "#ct-on", "Enter the date as dd.mm.yyyy.", "Введите дату в формате дд.мм.гггг."],
  ["contact, tomorrow", log, (p) => p.fill("#ct-on", "01.01.2099"), "#ct-on", "A contact cannot be in the future.", "Контакт не может быть в будущем."],
  ["contact, how", log, () => {}, 'input[name="ct-ch"]', "Say how the contact was made.", "Укажите, как был контакт."],
  ["sizes, ring", FORMS.sizes.open, (p) => p.fill("#ps-other", "99"), "#ps-other", "Ring sizes run from 12 to 25, in halves.", "Размеры колец — от 12 до 25, с шагом 0,5."],
  ["sizes, wrist", FORMS.sizes.open, (p) => p.fill("#ps-wrist", "3"), "#ps-wrist", "A wrist is 12 to 25 cm.", "Запястье — от 12 до 25 см."],
  ["date, which", FORMS.date.open, (p) => p.fill("#pd-date", "01.02"), 'input[name="pd-kind"]', "Choose what the date is.", "Выберите, что это за дата."],
  ["date, its name", FORMS.date.open, (p) => p.check('input[name="pd-kind"][value="other"]'), "#pd-label", "Name the date.", "Назовите дату."],
  ["date, not a date", FORMS.date.open, async (p) => { await p.check('input[name="pd-kind"][value="anniversary"]'); await p.fill("#pd-date", "31.02"); }, "#pd-date", "That is not a real date.", "Такой даты не существует."],
  ["date, empty", FORMS.date.open, (p) => p.check('input[name="pd-kind"][value="anniversary"]'), "#pd-date", "Enter the date as dd.mm or dd.mm.yyyy.", "Введите дату как дд.мм или дд.мм.гггг."],
];
// what the service refuses: [form, how it opens, a good value, the action, the service's sentence, the field, RU]
const REFUSED = [
  ["name", field("name"), (p) => fillName(p, "Zz Li"), "resolve_field", "A name must be 2 to 120 characters.", "#fe-other"],
  ["birth date", field("dob"), async (p) => { await p.fill("#fe-other", "14.03.2020"); await p.check('input[name="fe-basis"][value="client"]'); }, "resolve_field", "That date of birth is outside the plausible range.", "#fe-other"],
  ["phone, typed", field("phone"), async (p) => { await p.check('input[name="fe-src"][value="value"]'); await p.fill("#fe-other", "+998 90 123 99 99"); await p.check('input[name="fe-basis"][value="client"]'); }, "resolve_field", "That is not a phone number.", "#fe-other"],
  ["how do you know", field("name"), (p) => fillName(p, "Zz Li"), "resolve_field", "Say how the value was confirmed.", 'input[name="fe-basis"]'],
  ["set aside", reason, () => {}, "set_state", "Give a short reason.", "#state-reason"],
  ["note, empty", (p) => p.evaluate(() => addNoteFromFoot()), () => {}, "add_note", "Write the note first.", "#note-text"],
  ["owner", FORMS.owner.open, (p) => p.selectOption("#owner-new", { index: 1 }), "assign_owner", "That is already the owner.", "#owner-new"],
  ["contact preferences, note", FORMS.contact.open, (p) => p.fill("#contact-note", "Zz"), "set_contact", "Keep the contact note under 300 characters.", "#contact-note"],
  ["contact preferences, referred by", FORMS.contact.open, (p) => p.fill("#referred-by", "Zz"), "set_contact", 'Keep "referred by" under 120 characters.', "#referred-by"],
  ["a contact, when", log, (p) => p.check('input[name="ct-ch"][value="call"]'), "contact_add", "That date is too far back.", "#ct-on"],
  ["a contact, by whom", log, (p) => p.check('input[name="ct-ch"][value="call"]'), "contact_add", "Choose yourself or a current sales rep.", "#ct-by"],
  ["a contact, its note", log, (p) => p.check('input[name="ct-ch"][value="call"]'), "contact_add", "Keep the note under 500 characters.", "#ct-note"],
  ["sizes, necklace", FORMS.sizes.open, () => {}, "personal_set", "A necklace length is 35 to 100 cm.", "#ps-neck"],
  ["sizes, note", FORMS.sizes.open, () => {}, "personal_set", "Keep the note under 200 characters.", "#ps-note"],
  ["about", FORMS.about.open, (p) => p.fill("#pt-text", "Zz"), "personal_set", "Keep it under 2,000 characters.", "#pt-text"],
  ["address", FORMS.address.open, (p) => p.fill("#pt-text", "Zz"), "personal_set", "Keep the address under 500 characters.", "#pt-text"],
  ["preferences, metal", FORMS.prefs.open, () => {}, "personal_set", "Unknown metal.", 'input[name="pp-metal"]'],
  ["a date, its year", FORMS.date.open, async (p) => { await p.check('input[name="pd-kind"][value="anniversary"]'); await p.fill("#pd-date", "01.02.1700"); }, "date_add", "That year is out of range.", "#pd-date"],
  ["look up", lookup, (p) => p.fill("#lookup-ref", "DLD-0999"), "peek", "No record with that reference.", "#lookup-ref"],
  ["merge, its note", merge, (p) => p.fill("#merge-reason", "Zz"), "merge", "Keep the reason under 300 characters.", "#merge-reason"],
];
// about no field: above the buttons
const NOWHERE = [
  ["contact preferences", FORMS.contact.open, () => {}, "set_contact", "Nothing has changed."],
  ["a date", FORMS.date.open, async (p) => { await p.check('input[name="pd-kind"][value="anniversary"]'); await p.fill("#pd-date", "01.02"); }, "date_add", "Keep it to twelve dates per client."],
  ["preferences", FORMS.prefs.open, () => {}, "personal_set", "Keep each line under 300 characters."],
  ["the server failed", FORMS.about.open, (p) => p.fill("#pt-text", "Zz"), "personal_set", "Something went wrong on the server.", 500],
  ["look up, the server failed", lookup, (p) => p.fill("#lookup-ref", "DLD-0999"), "peek", "Something went wrong on the server.", 500],
];
const value = (page, sel) => page.evaluate((q) => { const n = document.querySelector(q); return n && "value" in n ? n.value : null; }, sel);
const errorsAt = (browser, phone, ru, part) => withPage(browser, phone, ru, async ({ page, st, calls, errors }) => {
  const P = "forms, wrong " + (phone ? "390 " : "1280 ") + (ru ? "RU" : "EN") + ", ";
  // the client open with no form on it: left as it is by Cancel, or opened afresh
  const onA = async () => { st.on = null; if (await page.$("#drawer form.editor")) { await cancel(page); await calm(page); } const s = await here(page); if (s.card !== A || s.ov !== "card" || s.edit) { await reset(page); await go(page, A); } };
  const word = (en) => page.evaluate((s) => tr(s), en);
  if (part === "page") for (const [name, opens, spoil, sel, en, rus] of WRONG) {
    await onA(); await opens(page); await page.waitForSelector("#drawer form.editor"); await spoil(page);
    const writes = () => calls.list.filter((c) => !["client", "clients", "reference", "stats"].includes(c.action)).length;
    const before = writes(), typed = await value(page, sel);
    await page.click(SAVE); await calm(page);
    const s = await seen(page, sel);
    check(P + name + ": the message is under its field, the cursor in it, both in sight", beside(s, ru ? rus : en), JSON.stringify(s));
    check(P + name + ": nothing is sent, what was typed stays", writes() === before && (await value(page, sel)) === typed);
  }
  else {
    for (const [name, opens, fill, action, en, sel] of REFUSED) {
      await onA(); await opens(page); await page.waitForSelector("#drawer form.editor"); await fill(page);
      st.on = (b) => (b.action === action ? { answer: [409, { error: en }] } : null);
      await page.click(SAVE); if (action === "merge") await yes(page);
      await page.waitForSelector("#drawer .form-err"); await calm(page);
      const s = await seen(page, sel), words = await word(en);
      check(P + "refused, " + name + ": the message is under its field, the cursor in it, both in sight", beside(s, words) && (!ru || /[а-яё]/i.test(words)), JSON.stringify(s));
    }
    for (const [name, opens, fill, action, en, code] of NOWHERE) {
      await onA(); await opens(page); await page.waitForSelector("#drawer form.editor"); await fill(page);
      st.on = (b) => (b.action === action ? { answer: [code || 409, { error: en }] } : null);
      await page.click(SAVE); await page.waitForSelector("#drawer .form-err"); await calm(page);
      const s = await above(page);
      check(P + "refused, " + name + ": about no field, so above the buttons, in sight, with the focus", noField(s, await word(en)), JSON.stringify(s));
    }
  }
  check(P + (part === "page" ? "seen by the page" : "refused") + ": no console errors", errors.list.length === 0, errors.list.join(" | "));
});

module.exports = async (run, browser) => {
  const jobs = [];
  for (const name of Object.keys(FORMS)) for (const phone of [false, true]) jobs.push(() => run("forms: ways out, " + name + (phone ? ", phone" : ", desktop"), () => waysOut(browser, name, phone)));
  for (const part of ["page", "refused"]) for (const ru of [false, true]) for (const phone of [false, true]) {
    jobs.push(() => run("forms: wrong, " + part + (phone ? " 390" : " 1280") + (ru ? " RU" : " EN"), () => errorsAt(browser, phone, ru, part)));
  }
  await lanes(4, jobs);
  await Promise.all(spare.splice(0).map((p) => p.ctx.close()));

  // after a message: typing puts it away, the next try starts clean, a redraw does not take the cursor
  await run("forms: after a message", async () => {
    const P = "forms, after a message: ";
    const { ctx, page, st, calls, errors } = await open(browser);
    await go(page, A); await field("name")(page); await fillName(page, "12"); await page.click(SAVE);
    await page.waitForSelector("#drawer .form-err");
    await page.keyboard.type("Zz L");
    check(P + "typing in the field puts the message away and keeps the cursor", !(await page.$("#drawer .form-err")) && !(await page.$("#drawer [aria-invalid], #drawer [aria-describedby]"))
      && (await page.evaluate(() => document.activeElement.id)) === "fe-other");
    await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy);
    check(P + "a name with two letters is saved", calls.filter((c) => c.action === "resolve_field").length === 1 && /[Z]z L/.test(await page.textContent("#drawer-title")));
    await field("name")(page); await fillName(page, "Ян"); await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy);
    check(P + "two letters are enough", (await page.textContent("#drawer-title")) === "Ян");
    // the language switched with a message on: the message follows, beside its field
    await field("name")(page); await fillName(page, "12"); await page.click(SAVE); await page.waitForSelector("#drawer .form-err");
    await page.evaluate(() => { if (S.cardId) renderDrawer(); });
    check(P + "drawn again: the message is still beside its field", (await page.getAttribute("#fe-other", "aria-invalid")) === "true" && (await page.$$("#drawer .form-err")).length === 1);
    // a second Enter after a message on a phone's panel does not press ×: the form is still there
    await page.focus("#fe-other"); await page.keyboard.press("Enter"); await calm(page); await page.keyboard.press("Enter"); await calm(page);
    check(P + "Enter twice keeps the form and what was typed", (await page.inputValue("#fe-other")) === "12");
    // a second field wrong after the first: one message, at the new place
    await page.fill("#fe-other", "Zz Two"); await page.evaluate(() => { S.edit.basis = ""; });
    await page.click(SAVE); await calm(page);
    check(P + "the next message stands at its own field, alone", beside(await seen(page, 'input[name="fe-basis"]'), "Say how you know."), JSON.stringify(await seen(page, 'input[name="fe-basis"]')));
    // another form opened after it starts clean
    await cancel(page); await page.waitForFunction(() => !S.edit && !S.popping);
    await field("gender")(page);
    check(P + "another form starts clean", !(await page.$("#drawer .form-err, #drawer [aria-invalid]")));
    // Restore on Details has no form: its message stays beside it
    check(P + "no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("forms: Enter after a message, phone", async () => {
    const P = "forms, Enter after a refusal on a phone: ";
    const { ctx, page, st } = await open(browser, true);
    st.on = (b) => (b.action === "set_contact" ? { answer: [409, { error: "Nothing has changed." }] } : null);
    await go(page, A); await FORMS.contact.open(page); await page.waitForSelector("#contact-note");
    await page.focus("#contact-note"); await page.keyboard.press("Enter"); await page.waitForSelector("#drawer .form-err");
    await page.keyboard.press("Enter"); await calm(page);
    check(P + "a second Enter does not close the panel", !!(await page.$("#drawer .sheet #contact-note")) && !!(await page.$("#drawer .form-err")));
    await ctx.close();
  });

  // each of the seven is saved: nothing asks after it; after a refused save it still asks
  await run("forms: after a save", async () => {
    const P = "forms, after a save: ";
    const { ctx, page, st, errors } = await open(browser);
    const good = { date: async (p) => { await p.check('input[name="pd-kind"][value="anniversary"]'); await p.fill("#pd-date", "01.02"); }, owner: (p) => p.selectOption("#owner-new", { index: 1 }) };
    const write = { date: "date_add", contact: "set_contact", owner: "assign_owner", "how do you know": "resolve_field" };
    for (const [name, F] of Object.entries(FORMS)) {
      st.on = (b) => (b.action === (write[name] || "personal_set") ? { answer: [500, { error: "Zz could not save." }] } : null);
      await reset(page); await go(page, A); await F.open(page); await page.waitForSelector("#drawer " + F.there);
      await F.change(page); if (good[name]) await good[name](page);
      await page.click(SAVE); await page.waitForSelector("#drawer .form-err");
      const d = await dirty(page); await tap(page, "#card-back"); const q = await asked(page); if (q) await no(page);
      check(P + name + ": refused, it still asks", d && isQ(q));
      st.on = null; await page.click(SAVE); await page.waitForFunction(() => !S.edit && !S.busy && !S.popping);
      const after = await dirty(page); await tap(page, "#card-back");
      check(P + name + ": saved, nothing asks", !after && (await quiet(page)) && !(await page.evaluate(() => S.cardId)));
      await page.waitForFunction(() => !S.popping);
    }
    check(P + "no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // the save is on its way and may still be refused: every way out asks; what became of it is said
  await run("forms: while a save is on its way", async () => {
    const P = "forms, a save on its way: ";
    const { ctx, page, st, calls, errors } = await open(browser);
    let free = null;
    const slow = (answer) => { st.on = (b) => (b.action === "personal_set" ? { hold: new Promise((r) => { free = r; }), answer } : null); };
    const send = async (words) => { const n = calls.length; await FORMS.about.open(page); await page.waitForSelector("#pt-text"); await page.fill("#pt-text", words); await page.click(SAVE);
      for (let i = 0; i < 100 && !calls.slice(n).some((c) => c.action === "personal_set"); i++) await page.waitForTimeout(20); };
    const said = () => page.evaluate(() => (document.querySelector("#toast.show") || {}).textContent || "");
    for (const [way, how, went] of [["another tab", (p) => tap(p, '#drawer .card-tab[data-tab="history"]'), (s) => s.card === A && s.tab === "history" && s.ov === "card"],
      ["another client", (p) => p.evaluate((id) => { openCard(id); }, B), (s) => s.card === B], ["the page's Back", (p) => tap(p, "#card-back"), (s) => !s.card && !s.ov],
      ["the browser's Back", (p) => p.goBack().catch(() => {}), (s) => s.card === A && s.ov === "card" && !s.edit]]) {
      slow(); await reset(page); await go(page, A); await send("Zz slow, " + way);
      await how(page); let q = await asked(page);
      check(P + way + ": asks", isQ(q), JSON.stringify(q));
      if (q) { await no(page); check(P + way + ": Stay keeps the form", (await page.inputValue("#pt-text")) === "Zz slow, " + way); await how(page); q = await asked(page); if (q) await yes(page); }
      check(P + way + ": Leave goes there", await arrives(page, went), JSON.stringify(await here(page)));
      const at = await here(page);
      free(); await page.waitForFunction(() => /Saved/.test((document.querySelector("#toast.show") || {}).textContent || "")).catch(() => {}); await calm(page);
      check(P + way + ": the save is said and stored, the place does not move", /^Saved/.test(await said()) && same(await here(page), at)
        && cardOf(A)[1].personal.about === "Zz slow, " + way, JSON.stringify([await said(), at, await here(page)]));
      await page.evaluate(() => document.querySelector("#toast").classList.remove("show"));
    }
    slow([409, { error: "Keep it under 2,000 characters." }]); await reset(page); await go(page, A); await send("Zz refused later");
    await tap(page, '#drawer .card-tab[data-tab="history"]'); if (await asked(page)) await yes(page); await calm(page); free();
    await page.waitForSelector("#toast-stay").catch(() => {});
    check(P + "refused after the form was left: said in a line that stays", norm(await page.textContent("#toast-stay p").catch(() => "")) === "Not saved for " + A + ": Keep it under 2,000 characters.");
    // a way out of the page itself asks as well: the save could be cut off there
    slow(); await reset(page); await go(page, A); await send("Zz slow, the wordmark");
    await tap(page, "header.kit-head .kit-brand");
    const q = await asked(page); check(P + "the wordmark leaves the page, so it still asks", isQ(q)); if (q) await no(page);
    free(); await page.waitForFunction(() => !S.busy);
    check(P + "no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a form with typing, "Log contact" or "Add note" pressed, Stay: the form is still on its tab
  await run("forms: another form from another tab", async () => {
    const P = "forms, Log contact beside a typed field: ";
    const { ctx, page } = await open(browser);
    for (const [name, sel] of [["Log contact", ".log-contact"], ["Add note", ".add-note"]]) {
      await reset(page); await go(page, A); await field("name")(page); await page.fill("#fe-other", "Zz typed");
      await tap(page, "#drawer " + sel); const q = await asked(page); if (q) await no(page);
      await page.evaluate(() => renderDrawer());
      check(P + name + ": Stay keeps the form on its tab, also when the page is drawn again", isQ(q) && (await page.inputValue("#fe-other").catch(() => null)) === "Zz typed" && (await page.evaluate(() => S.cardTab)) === "cleanup");
      await tap(page, "#drawer " + sel); if (await asked(page)) await yes(page); await calm(page);
      check(P + name + ": Leave opens it", !!(await page.$(name === "Add note" ? "#note-text" : "#ct-on")));
    }
    await ctx.close();
  });
};
Object.assign(module.exports, { open, go, tap });         // the same page for qa/rights.js
