/* ===========================================================================
   "Ask": a question about the pieces, in words, and a checked answer (28 Dec 2026). The service is assistant-api; it only
   reads. This file is the button (the row above the grid, the design page, the menu) and the panel, on openPanel (floor.js).

   What the page answers for itself:
   * The service gives words and ids. Every price, stock word and size on a card is drawn here from catalogue-api, and asked
     again with every answer and every opening of the panel: a card says what is true now, and a design that has left the
     Catalogue has none.
   * What comes from the service goes in as text, never as markup.
   * Staff only: client view, Lock and "New question" drop the conversation and an answer on its way (askDrop).
   * It is a guest: when its service is off, fails or cannot be reached there is no button, and nothing else is different.
   ========================================================================= */
Object.assign(RU, {
  "Ask": "Спросить",
  "Ask Delardi AI": "Спросить Delardi AI",
  "New question": "Новый вопрос",
  "You": "Вы",
  "What would you like to know?": "О чём спросить?",
  "Answers from the Catalogue. It can be wrong: check before you tell a client.": "Отвечает по данным каталога. Может ошибаться: проверьте перед тем, как сказать клиенту.",
  "Ask about a piece": "Вопрос об изделии",
  "Do not type or paste client names or phone numbers.": "Не пишите и не вставляйте имена и телефоны клиентов.",
  "The question can be at most 500 characters. The rest was left out.": "Вопрос: не больше 500 знаков. Остальное не вошло.",
  "Looking in the Catalogue…": "Ищу в каталоге…",
  "From the Catalogue, {time}": "Из каталога, {time}",
  "{fact}: not confirmed": "{fact}: не подтверждено",
  "{fact}: no entry": "{fact}: нет данных",
  "Not confirmed": "Не подтверждено",
  "No entry": "Нет данных",
  "Helpful": "Помогло",
  "Not right": "Неверно",
  "Show all {n} in the list": "Показать все {n} в списке",
  "Text for the client": "Текст для клиента",
  "Copy": "Скопировать",
  "Text copied.": "Текст скопирован.",
  "No answer came. Your question is still here. Try again.": "Ответ не пришёл. Ваш вопрос сохранён. Попробуйте ещё раз.",
  "You have reached today's limit. The search and filters work as usual.": "На сегодня лимит исчерпан. Поиск и фильтры работают как обычно.",
  "Questions are not available now. The search and filters work as usual.": "Вопросы сейчас недоступны. Поиск и фильтры работают как обычно.",
  // the examples before the first question: they name no brand and no collection
  "Which earrings are under 50 million?": "Какие серьги есть до 50 млн?",
  "Which rings are in stock in size 52?": "Какие кольца есть в наличии в размере 52?",
  "Which automatic watches are in stock?": "Какие часы с автоподзаводом есть в наличии?",
  "What do we have as a gift for a woman under 30 million?": "Что есть в подарок женщине до 30 млн?",
  "How do I describe this piece to a client?": "Как описать это изделие клиенту?",
  "What is this piece made of?": "Из чего сделано это изделие?",
  "Which sizes of this piece are in stock?": "Какие размеры этого изделия есть в наличии?",
  "What do we have that is like this piece?": "Что у нас есть похожее на это изделие?",
});
const ASK_EXAMPLES = ["Which earrings are under 50 million?", "Which rings are in stock in size 52?", "Which automatic watches are in stock?", "What do we have as a gift for a woman under 30 million?"];
const ASK_EXAMPLES_PIECE = ["How do I describe this piece to a client?", "What is this piece made of?", "Which sizes of this piece are in stock?", "What do we have that is like this piece?"];
// not in RU: the report form (floor.js) has the same English with other Russian words
const askWrongWords = () => (LANG === "ru" ? "Что неверно?" : "What is wrong?");
const ASK_API = API.replace("catalogue-api", "assistant-api");
const ASK_MS = 50000;      // the service gives itself 45 s: longer than a call to the Catalogue may take (apiLimit)
const ASK_MAX = 500, ASK_CARDS = 5;

// on: the service said that this person may ask (null: not known). The rest is one conversation; askDrop puts a new object in
// its place, so an answer on its way finds that S.ask is no longer the one it was asked for, and is dropped.
//   items: { q, id, d (the answer; null while it is on its way), rows (its cards; undefined until they came), … }
const askEmpty = (on) => ({ on, conversation: null, items: [], draft: "", asking: null, failed: null, again: null, cut: false, cardSeq: 0, els: null });
S.ask = askEmpty(null);
function askDrop() {
  const A = S.ask;
  if (A.asking) A.asking.abort();
  S.ask = askEmpty(A.on);
  if (A.els && !S.locked && !S.client) { S.ask.els = A.els; askDraw(); }
}

/* ----------------------------------------------------------- the service */
// Its own call: a longer limit, and no failure of it says anything about the Catalogue or the line (no band, no toast).
async function askCall(action, payload, ms, ctl = new AbortController()) {
  const short = Number(window.__API_TIMEOUT_MS), timer = setTimeout(() => ctl.abort(), short > 0 && short < ms ? short : ms);   // the checks' shorter limit, as in apiLimit
  try {
    const res = await fetch(ASK_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, token: S.session.token, ...payload }), signal: ctl.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error("assistant " + res.status), { status: res.status, code: data && data.code });
    if (!data || typeof data !== "object") throw new Error("assistant: no answer");
    return data;
  } finally { clearTimeout(timer); }
}
// May this person ask? Beside the start, never before it. Whatever goes wrong here, a refusal too, is "no": the Catalogue's
// own calls say when a session is over.
async function askStatus() {
  const sess = S.session;
  if (!sess || S.locked || S.client) return;
  let d = null;
  try { d = await askCall("status", {}, 20000); } catch (e) { /* no button */ }
  if (S.session !== sess || S.locked) return;
  S.ask.on = !!(d && d.on === true);
  askPlace();
}
window.addEventListener("online", () => { if (!S.ask.on) askStatus(); });

/* ------------------------------------------------------------ the button */
const askButton = () => (S.ask.on && !S.client && !S.locked ? el("button", { class: "btn ask-on", id: "ask-btn", type: "button", "aria-haspopup": "dialog", onclick: () => openAsk("#ask-btn"), text: tr("Ask") }) : null);
// In the menu, under its own heading (app.js renderHeader): the menu closes first.
const askMenu = () => (S.ask.on && !S.client ? [{ label: tr("Ask Delardi AI"), nodes: [el("button", { class: "kit-hbtn ask-menu", type: "button", onclick: () => { kitMenuClose(); openAsk(".kit-burger"); }, text: tr("Ask") })] }] : []);
// The status came after the page was drawn: the button is put in, or taken out, where it stands. The page is not drawn again:
// somebody may be typing in it.
function askPlace() {
  const bar = $(".listbar"), acts = $(".mp-actions"), b = askButton();
  if (bar && bar._parts) { bar._parts.ask = b; placeScope(bar); }
  if (acts) { const old = $(".ask-on", acts); if (old) old.remove(); if (b) acts.firstChild.after(b); }
}

/* ------------------------------------------------------------- the panel */
const askTouch = () => window.matchMedia("(pointer: coarse)").matches;
// The piece on screen: the design and the colour of the design page, else nothing.
function askPiece() {
  const { view, params } = parseHash(), d = view === "model" && S.model && S.model.data;
  return d && d.variants.length ? { model_id: d.model.model_id, variant_id: colourShown(d.variants, params.get("v")).variant_id } : null;
}
function openAsk(opener) {
  if (S.panel || !S.ask.on || S.client || S.locked) return;
  searchNow();   // a search still waiting goes first, as before the filter panel
  const box = el("div", { class: "panel sheet ask", role: "dialog", "aria-modal": "true" });
  S.ask.els = { box };
  askDraw();
  openPanel(box, { opener, focus: askFocusOn(), closed: () => { S.ask.els = null; askFit(false); } });
  askFit(true);
  askToEnd();
  askCards();   // what was sold or hidden since the panel was closed
}
// Where the focus goes: the field; on a touch screen the way out, so that the keyboard does not cover the page unasked.
const askFocusOn = () => { const E = S.ask.els; return askTouch() ? E.close : E.field; };
// The whole panel: when it opens, for a new conversation, in another language. Everything else changes its own part.
function askDraw() {
  const A = S.ask, E = A.els, was = E.field && document.activeElement === E.field ? [E.field.selectionStart, E.field.selectionEnd] : null;
  E.lang = LANG;
  const head = panelHead(tr("Ask Delardi AI"));
  head.prepend(el("img", { class: "ask-mark", src: "__ASSISTANT__", alt: "", width: "32", height: "32" }));   // the assistant's mark, decoration: the title beside it says what this is
  E.close = head.lastChild;
  E.close.before(el("button", { class: "linkbtn", type: "button", onclick: () => { askDrop(); askFocusOn().focus(); }, text: tr("New question") }));
  E.list = el("div", { class: "ask-list" });
  E.scroll = el("div", { class: "scroll" }, [E.list]);
  E.field = el("input", { id: "ask-q", type: "text", maxlength: String(ASK_MAX), autocomplete: "off", enterkeyhint: "send", placeholder: tr("Ask about a piece"), "aria-label": tr("Ask about a piece"), "aria-describedby": "ask-note", value: A.draft, onpaste: askPaste,
    oninput: (e) => { const A = S.ask; A.draft = e.target.value; if (A.cut && e.inputType !== "insertFromPaste") { A.cut = false; askSync(); } } });
  E.go = el("button", { class: "btn primary", type: "submit", text: tr("Ask") });
  E.fail = el("div", { class: "ask-fail" });
  // the one place that is read out: that it is looking, then the answer, once. It stays through a redraw, so nothing is read twice
  E.said = E.said || el("div", { class: "sr-only", role: "status", "aria-live": "polite" });
  E.box.setAttribute("aria-label", tr("Ask Delardi AI"));
  E.box.replaceChildren(head, E.scroll, el("footer", {}, [E.fail,
    el("form", { class: "ask-form", novalidate: "novalidate", onsubmit: (e) => { e.preventDefault(); askSend(S.ask.draft); } }, [E.field, E.go]),
    el("p", { class: "ask-note", id: "ask-note", text: tr("Do not type or paste client names or phone numbers.") })]), E.said);
  if (!A.items.length) { askSay(""); askStart(); }
  for (const it of A.items) askAdd(it);
  askSync();
  if (was) { E.field.focus({ preventScroll: true }); E.field.setSelectionRange(...was); }
}
// app.js render: the page behind was drawn again. The panel only when the language is another one.
function renderAsk() { if (S.ask.els && S.ask.els.lang !== LANG) { askDraw(); askToEnd(); } }
const askSay = (text) => { const E = S.ask.els; if (E && E.said.textContent !== text) E.said.textContent = text; };
function askStart() {
  S.ask.els.list.replaceChildren(el("h3", { class: "ask-h", text: tr("What would you like to know?") }),
    el("p", { class: "ask-lead", text: tr("Answers from the Catalogue. It can be wrong: check before you tell a client.") }),
    ...(askPiece() ? ASK_EXAMPLES_PIECE : ASK_EXAMPLES).map((x) => el("button", { class: "ask-ex", type: "button", onclick: () => askSend(tr(x), true), text: tr(x) })));
}
// The foot as things stand: the field cannot be typed in while an answer is on its way, so a question that fails has its place
// in it. Neither is switched off (that would drop the focus): a second press does nothing.
function askSync() {
  const A = S.ask, E = A.els;
  if (!E) return;
  E.field.readOnly = !!A.asking;
  if (E.field.value !== A.draft) E.field.value = A.draft;
  if (A.asking) E.go.setAttribute("aria-disabled", "true"); else E.go.removeAttribute("aria-disabled");
  E.fail.replaceChildren(...(A.failed ? [errorPanel(tr(A.failed), A.again, A.again && (() => askSend(A.again, true)))] : []),
    ...(A.cut ? [el("p", { class: "err", role: "alert", text: tr("The question can be at most 500 characters. The rest was left out.") })] : []));
}
// A client's message is often pasted, and the field keeps ASK_MAX characters of it without a word: then the panel says so, until
// the person types or asks. (askSync runs before the browser puts the text in: it leaves the field as it is.)
function askPaste(e) {
  const A = S.ask, n = e.target, text = ((e.clipboardData && e.clipboardData.getData("text")) || "").replace(/\r\n/g, "\n");   // not trimmed: the field counts spaces too
  const cut = !A.asking && n.value.length - (n.selectionEnd - n.selectionStart) + text.length > ASK_MAX;
  if (cut !== A.cut) { A.cut = cut; askSync(); }
}
const askToEnd = () => { const E = S.ask.els; if (E && S.ask.items.length) E.scroll.scrollTop = E.scroll.scrollHeight; };

/* ----------------------------------------------- a question, its answer */
async function askSend(text, example) {
  const A = S.ask, q = String(text).trim().slice(0, ASK_MAX), sess = S.session;
  if (A.asking) return;
  if (!q) { A.els.field.focus(); return; }
  const it = { q, d: null }, ctl = A.asking = new AbortController(), here = () => S.ask === A && S.session === sess && !S.locked && !S.client;
  const draft = example ? A.draft : "";   // an example leaves what was being typed where it is
  A.draft = draft; A.failed = A.again = null; A.cut = false;
  if (!A.items.length) A.els.list.replaceChildren();
  A.items.push(it);
  askAdd(it); askSync(); askSay(tr("Looking in the Catalogue…")); askToEnd();
  if (example) askFocusOn().focus();
  let d = null, err = null;
  try {
    d = await askCall("ask", { ...(A.conversation ? { conversation: A.conversation } : {}), question: q, lang: LANG, ...askPiece() }, ASK_MS, ctl);
    if (typeof d.text !== "string" || !d.text.trim()) throw new Error("assistant: no words");
  } catch (e) { err = e; }
  if (!here()) return;
  A.asking = null;
  if (err) return askFailed(it, err, draft);
  A.conversation = d.conversation || A.conversation;
  it.d = d; it.id = d.id;
  it.ids = (Array.isArray(d.cards) ? d.cards : []).filter((x) => typeof x === "string").slice(0, ASK_CARDS);
  if (!A.els) return;            // the panel is closed: it is there when it is opened again
  askAdd(it); askSync(); askSay(d.text);
  // the question at the top of what is seen: a long answer is read from its beginning
  A.els.scroll.scrollTop = it.node.offsetTop - A.els.list.offsetTop;
  askCards();
}
// It did not go: the question is back in the field, or, where the field holds other typing (an example), it is kept in the
// error panel, whose Try again sends it. 401: locked, as after every call. Off, over the budget, no right: asked
// again whether there is a button.
function askFailed(it, e, draft) {
  const A = S.ask, off = e.status === 403 || (e.status === 503 && (e.code === "off" || e.code === "budget"));
  if (e.status === 401) { lockDown(); return; }
  A.items = A.items.filter((x) => x !== it);
  const typed = !!(draft && draft.trim());
  A.draft = typed ? draft : it.q;
  A.failed = e.code === "limit" ? "You have reached today's limit. The search and filters work as usual."
    : off ? "Questions are not available now. The search and filters work as usual." : "No answer came. Your question is still here. Try again.";
  A.again = typed && e.code !== "limit" && !off ? it.q : null;
  if (e.status === 503 || off) askStatus();
  if (!A.els) return;
  it.node.remove(); askSay("");
  if (!A.items.length) askStart();
  askSync();
}

// One question with its answer. Drawn when it is asked and again when it is answered; its cards and its foot change alone.
function askAdd(it) {
  const E = S.ask.els, d = it.d, old = it.node && it.node.parentNode === E.list ? it.node : null;
  it.cards = el("div", { class: "ask-cards" }); it.drawn = null;
  const more = d && askMore(d.more);
  it.node = el("div", { class: "ask-item" }, [
    el("div", { class: "ask-you" }, [el("span", { class: "lbl", text: tr("You") }), el("div", { text: it.q })]),
    ...(!d ? [el("p", { class: "ask-wait", text: tr("Looking in the Catalogue…") })] : [
      el("p", { class: "ask-text", text: d.text }), it.cards,
      more ? el("button", { class: "linkbtn ask-more", type: "button", onclick: () => askLeave(more), text: tr("Show all {n} in the list", { n: d.more.total }) }) : null,
      typeof d.client_text === "string" && d.client_text ? el("div", { class: "ask-client" }, [el("div", { class: "lbl", text: tr("Text for the client") }), el("p", { text: d.client_text }),
        el("button", { class: "linkbtn", type: "button", onclick: () => copyText(d.client_text, tr("Text copied.")), text: tr("Copy") })]) : null,
      askFoot(it)])]);
  if (old) old.replaceWith(it.node); else E.list.append(it.node);
  if (d) askRows(it);
}
// Where the answer comes from. Only an answer that is "ok" says that it is from the Catalogue, with the time; one with facts
// it could not give or confirm names them as the design page does, and says the same without a name where it has none.
function askSource(d) {
  const form = { missing: ["{fact}: no entry", "No entry"], unconfirmed: ["{fact}: not confirmed", "Not confirmed"] }[d.status];
  if (!form) return d.status !== "ok" || isNaN(new Date(d.at)) ? "" : tr("From the Catalogue, {time}", { time: inTashkent(d.at).toISOString().slice(11, 16) });
  const facts = (Array.isArray(d.facts) ? d.facts : []).filter((k) => Object.prototype.hasOwnProperty.call(ATTR, k) && ATTR[k].l);
  return facts.length ? facts.map((k) => tr(form[0], { fact: tr(ATTR[k].l) })).join(" · ") : tr(form[1]);
}
// The list with everything the answer found, where the page's address can say those filters. If it cannot, the list would
// show another number than the button: then there is no button.
function askMore(more) {
  if (!more || !(more.total > 0) || !more.filters || typeof more.filters !== "object" || !v2on()) return null;
  const flat = (f) => JSON.stringify(Object.keys(f).sort().map((k) => [k, Array.isArray(f[k]) ? f[k].map((x) => (x && x.collection ? x.brand + "::" + x.collection : String(x))).sort() : f[k]])
    .filter(([k, v]) => v && v.length !== 0 && !(k === "availability" && v === "all")));
  try {
    const hash = listHashV2({ ...more.filters, availability: more.filters.availability || "all" });
    return flat(v2FilterBody(filtersFromV2(new URLSearchParams(hash.split("?")[1] || "")))) === flat(more.filters) ? hash : null;
  } catch (e) { return null; }   // not filters as the page knows them
}
// Another page, from the panel: it closes, its step in the history becomes that page (Back leads to where it was opened).
function askLeave(hash) {
  if (S.curView === "list" && S.list) S.list.scrollY = window.scrollY;
  S.histDepth = (S.histDepth || 0) + 1;
  S.panel.close(false, "page");
  Promise.resolve(layerClosed(hash)).then(() => { if (!S.panel && !S.locked && document.activeElement === document.body) kitLayerRefocus(null, "", null); });
}

/* ------------------------------------------------------------- the cards */
// The designs of every answer, asked of the Catalogue together.
async function askCards() {
  const A = S.ask, seq = ++A.cardSeq, its = A.items.filter((it) => it.d), ids = [...new Set(its.flatMap((it) => it.ids))];
  if (!ids.length) return;
  const by = new Map(), parts = [];
  for (let i = 0; i < ids.length; i += CARD_IDS_MAX) parts.push(ids.slice(i, i + CARD_IDS_MAX));
  // until they have come, the cards from before keep their photo and name only: what they say of price and stock may be over
  for (const it of its) if (it.rows && !it.failed) { it.wait = true; if (A.els) askRows(it); }
  let err = null;
  try { for (const d of await Promise.all(parts.map((part) => call("list", { ids: part, limit: part.length, sort: "reference" })))) for (const m of d.rows || []) by.set(m.model_id, m); }
  catch (e) { err = e; }
  if (S.ask !== A || A.cardSeq !== seq || S.locked || S.client) return;
  for (const it of its) {
    it.wait = false;
    it.failed = err && it.ids.length ? err : null;   // then no card stays: its price and stock word may no longer be true
    if (!err) it.rows = it.ids.map((id) => by.get(id)).filter(Boolean);
    if (A.els) askRows(it);
  }
}
// The cards of one answer. The same designs again keep their cards, and only the words in them change: the focus may be on one.
function askRows(it) {
  const now = JSON.stringify([it.rows, !!it.failed, !!it.wait]);
  if (it.drawn === now) return;
  const old = [...it.cards.children], next = it.rows && !it.failed ? it.rows.map((m) => askCard(m, it.wait)) : [];
  if (next.length && next.length === old.length && next.every((n, i) => n.getAttribute("href") === old[i].getAttribute("href"))) {
    it.drawn = now;
    next.forEach((n, i) => { for (const part of [".ask-ph", ".ask-what", ".ask-side"]) { const a = $(part, old[i]), b = $(part, n); if (a.outerHTML !== b.outerHTML) a.replaceWith(b); } });
    return;
  }
  const on = it.cards.contains(document.activeElement) ? document.activeElement.getAttribute("href") : null;
  it.drawn = now;
  it.cards.replaceChildren(...(it.failed ? [errorPanel(whyText(it.failed), null, () => askRetryCards(it))]
    : it.rows ? next : it.ids.map(() => el("div", { class: "skel" }))));
  if (on) ([...it.cards.querySelectorAll("a")].find((a) => a.getAttribute("href") === on) || S.ask.els.close).focus({ preventScroll: true });
}
// Try again on the cards. Its button goes, so the focus waits on Close and then takes the first card. The cards from before
// are not drawn while the new ones are on their way.
async function askRetryCards(it) {
  S.ask.els.close.focus({ preventScroll: true });
  it.failed = null; it.rows = undefined; askRows(it);
  await askCards();
  const E = S.ask.els, first = it.cards.querySelector("a");
  if (E && first && document.activeElement === E.close) first.focus({ preventScroll: true });
}
// One design: this very reference, with its own price, also where a design has several versions.
// wait: without what may have changed (price, stock word, sizes).
function askCard(m, wait) {
  const url = photoUrl(m.image_key), hash = "#/model/" + encodeURIComponent(m.model_id), price = cardPrice({ ...m, matched: [m.model_id] });
  const open = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;   // a new tab, as from any link
    e.preventDefault();
    const at = parseHash();
    if (at.view === "model" && at.arg === m.model_id) leavePanel(); else askLeave(hash);
  };
  return el("a", { class: "ask-card", href: hash, onclick: open }, [
    el("span", { class: "ask-ph" }, [url ? el("img", { src: url, alt: "", decoding: "async" }) : el("span", { text: tr("Photo coming soon") })]),
    el("span", { class: "ask-what" }, [el("span", { class: "ask-nm", text: modelTitle(m) }), el("span", { class: "ask-meta", text: [m.brand, m.article, wait ? "" : (m.size_keys || []).join(", ")].filter(Boolean).join(" · ") })]),
    el("span", { class: "ask-side" }, wait ? [el("span", { class: "skel" })] : [price ? el("span", { class: "ask-price", text: price }) : null, stockWord(availOf(m))]),
  ]);
}

/* -------------------------------------------------- Helpful, Not right */
function askFoot(it) {
  if (it.d.status === "declined") return null;
  const btn = (text, onclick) => el("button", { class: "linkbtn", type: "button", onclick, text: tr(text) });
  const F = it.foot = { yes: btn("Helpful", () => askOpinion(it, true)), no: btn("Not right", () => { it.wrong = !it.wrong; askOpinionDraw(it); if (it.wrong) F.text.focus(); }), host: el("div") };
  const root = el("div", {}, [el("div", { class: "ask-foot" }, [el("span", { class: "ask-src", text: askSource(it.d) }), F.yes, F.no]), F.host]);
  askOpinionDraw(it);
  return root;
}
function askOpinionDraw(it) {
  const F = it.foot;
  F.yes.setAttribute("aria-pressed", it.helpful === true ? "true" : "false");
  F.no.setAttribute("aria-pressed", it.helpful === false ? "true" : "false");
  F.no.setAttribute("aria-expanded", it.wrong ? "true" : "false");
  if (it.wrong && !F.text) {
    const id = "ask-wrong-" + S.ask.items.indexOf(it);
    F.text = el("textarea", { id, rows: "2", maxlength: String(ASK_MAX), value: it.said || "", oninput: (e) => { it.said = e.target.value; } });
    F.err = el("p", { class: "err", role: "alert" });
    F.host.replaceChildren(el("form", { class: "ask-wrong", novalidate: "novalidate", onsubmit: (e) => { e.preventDefault(); askOpinion(it, false); } },
      [el("label", { class: "lbl", for: id, text: askWrongWords() }), F.text, F.err, el("button", { class: "btn", type: "submit", text: tr("Send") })]));
  }
  if (!it.wrong && F.text) { F.text = F.err = null; F.host.replaceChildren(); }
  if (F.err) F.err.textContent = it.unsent ? tr(NO_ANSWER) : "";
}
async function askOpinion(it, helpful) {
  if (it.sending || (helpful && it.helpful === true)) return;
  const A = S.ask, sess = S.session, was = it.helpful, text = (it.said || "").trim();
  it.sending = true; it.helpful = helpful; it.unsent = false; askOpinionDraw(it);
  let err = null;
  try { await askCall("feedback", { id: it.id, helpful, ...(!helpful && text ? { text } : {}) }, 20000); } catch (e) { err = e; }
  it.sending = false;
  if (S.ask !== A || S.session !== sess || S.locked || S.client) return;
  if (err && err.status === 401) { lockDown(); return; }
  if (err) it.helpful = was; else if (!helpful) it.wrong = false;   // a "Helpful" answered late leaves the form that was opened after it
  it.unsent = !!err && !helpful;
  if (err && helpful) toast(tr(NO_ANSWER), true);
  if (!A.els) return;
  const inForm = it.foot.host.contains(document.activeElement);
  askOpinionDraw(it);
  if (!err && !helpful && inForm) it.foot.no.focus({ preventScroll: true });
}

/* ------------------------------------------------ the on-screen keyboard */
// An iPhone draws its keyboard over the page: a panel as tall as the screen would have its field under it. While the keyboard
// is up the panel takes the part of the screen that is left. A page that is zoomed in is left alone.
function askFit(on) {
  const vv = window.visualViewport;
  if (!vv) return;
  for (const ev of ["resize", "scroll"]) vv[on ? "addEventListener" : "removeEventListener"](ev, askFitNow);
  if (on) askFitNow();
}
function askFitNow() {
  const vv = window.visualViewport, E = S.ask.els;
  if (!E) return;
  const up = Math.abs(vv.scale - 1) < 0.02 && window.innerHeight - vv.height > 80, h = up ? Math.round(vv.height) + "px" : "";
  E.box.style.marginTop = up ? Math.round(vv.offsetTop) + "px" : "";
  E.box.classList.toggle("tight", up && vv.height < 320);
  if (E.box.style.height === h) return;
  E.box.style.height = h;
  const at = document.activeElement;
  if (up && at === E.field) askToEnd(); else if (up && E.list.contains(at)) at.scrollIntoView({ block: "nearest" });   // what is wrong is typed among the answers
}
