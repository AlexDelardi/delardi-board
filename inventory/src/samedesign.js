/* ===========================================================================
   Stock — "Same design?", under the review queue (Catalogue folding, step 3).
   The Catalogue shows one card per design with buttons for its versions. A new
   reference finds its card by itself; when the rule is not sure, a person with
   the manage right is asked here: the new reference beside the card it may
   belong to, why it is asked, and two answers. Both can be taken back below,
   so nothing asks "are you sure". No piece, price or sale changes.
   S.sd = { open, lately, base, err, busy: model_id | null, fault: { id, text } | null }. Loaded on login, when the tab
   opens, after an answer and after an upload that raised a question. A service from before answers "Unknown action":
   the section is then left out.
   ========================================================================= */
Object.assign(RU, {
  "Same design?": "Одна модель?",
  "Same design": "Одна модель",
  "Keep apart": "Разные модели",
  "New arrivals that may be a version of a design we have. Same design: one card in the Catalogue, with a button for each version. Keep apart: a card of its own. Stock and prices do not change.":
    "Новые поступления, которые могут быть версией известной модели. «Одна модель»: одна карточка в Каталоге с кнопкой для каждой версии. «Разные модели»: отдельная карточка. Остатки и цены не меняются.",
  "New arrival": "Новое поступление",
  "On this card now": "Сейчас на карточке",
  "{n} versions on this card": "Версий на карточке: {n}",
  "Asked because {why}.": "Почему спрашиваем: {why}.",
  "Latest answers": "Последние ответы",
  "{a}: same design as {b}": "{a}: одна модель с {b}",
  "{a}: same design": "{a}: одна модель",
  "{a}: kept apart from {b}": "{a}: отдельно от {b}",
  "{a}: kept apart": "{a}: отдельно",
  "Undo": "Отменить",
  "Undo: {a}": "Отменить: {a}",
  "One card now.": "Теперь одна карточка.",
  "Kept apart.": "Оставлено отдельно.",
  "Answer undone.": "Ответ отменён.",
  "This question is closed already.": "На этот вопрос уже ответили.",
  "This question has changed. Look at it again.": "Вопрос изменился. Посмотрите ещё раз.",
  "That answer was changed meanwhile.": "Этот ответ уже изменили.",
  "A later answer depends on this one. Undo that first.": "От этого ответа зависит более поздний. Сначала отмените его.",
  "the prices are far apart": "цены сильно отличаются",
  "the carat differs": "отличается каратность",
  "the stones differ": "отличаются камни",
  "the shade of its coloured stones is not on file": "оттенок цветных камней не указан",
  "its stones are not on file": "камни не указаны",
  "the gold or colour is the same, or not on file": "золото или цвет совпадает либо не указан",
  "the names differ": "отличаются названия",
  "the name and the number do not both agree": "название и номер не совпадают вместе",
  "it fits two cards": "подходит к двум карточкам",
  "a similar one was kept apart": "похожий артикул оставили отдельно",
  "a similar one is still in question": "о похожем артикуле ещё не решено",
  "something does not fit": "что-то не сходится",
});
// cat_fold_suggest's reasons, as the end of a sentence
const SAME_WHY = { price_gap: "the prices are far apart", carat_differs: "the carat differs", stones_differ: "the stones differ",
  coloured_stones: "the shade of its coloured stones is not on file", not_readable: "its stones are not on file",
  same_button: "the gold or colour is the same, or not on file", name_differs: "the names differ", name_or_number: "the name and the number do not both agree",
  two_folds: "it fits two cards", asked_before: "a similar one was kept apart", in_question: "a similar one is still in question" };
const sameWhy = (reasons) => (reasons && reasons.length ? reasons : [""]).map((r) => tr(SAME_WHY[r] || "something does not fit"))
  .filter((x, i, a) => a.indexOf(x) === i).join(", ");
const SAME_GOLD = { WG: "White gold", YG: "Yellow gold", PG: "Rose gold" };

let sdSeq = 0;
const sameOpen = () => (S.sd && S.sd.open) || [];
function sameTake(sd, doc) {
  Object.assign(sd, { open: doc.open || [], lately: doc.lately || [], base: doc.photo_base || "" });
}
async function loadSame(opened) {
  if (S.locked || !S.rights.manage) return;
  const sd = S.sd || (S.sd = { open: null, lately: [], base: "", busy: null, fault: null });
  const seq = ++sdSeq;
  try {
    const doc = await api("designs");
    if (S.locked || S.sd !== sd || seq !== sdSeq) return;
    sameTake(sd, doc);
  } catch (e) {                                  // the queue above stands without it; it is asked again with the tab
    if (opened && !S.locked && S.sd === sd && seq === sdSeq && sameOpen().length && $("#sd-host") && !errorUp()) toast(tr("Could not load the reviews.") + " " + e.message, true);
    return;
  }
  countReviews(); drawReviews(); drawSame();
}
// One reference: its picture, name, reference, gold and price.
function sameFace(d, base, label, count) {
  const none = () => el("span", { class: "sd-pic none" }, el("span", { class: "small", text: tr("No photo") }));
  const gold = (d.colours || []).map((c) => (SAME_GOLD[c] ? tr(SAME_GOLD[c]) : c)).join(", ");
  const name = [d.model_name, d.brand].find((x) => !blank(x)) || "—";
  return el("div", { class: "sd-face" },
    el("span", { class: "lbl", text: label }),
    blank(d.thumb) || !base ? none() : el("img", { class: "sd-pic", src: base + d.thumb, alt: "", loading: "lazy", onerror: (e) => e.target.replaceWith(none()) }),
    el("span", { class: "item", text: name }),
    el("span", { class: "small", text: [d.brand === name ? null : d.brand, d.article].filter((x) => !blank(x)).join(" · ") }),
    gold ? el("span", { class: "small", text: gold }) : null,
    el("span", { class: "sd-price", text: blank(d.price_uzs) ? tr("No price yet") : fmtMoney(d.price_uzs) }),
    count > 1 ? el("span", { class: "small", text: tr("{n} versions on this card", { n: count }) }) : null);
}
function sameQuestion(q, sd) {
  const busy = sd.busy ? true : null, fault = sd.fault && sd.fault.id === q.model_id ? sd.fault.text : null, many = q.cards.length > 1;
  const same = (c) => el("button", { type: "button", class: "btn primary", "data-same": c.model_id, disabled: busy,
    "aria-label": tr("Same design") + ": " + q.article + ", " + c.article, onclick: () => sameAnswer(q, "join", c), text: tr("Same design") });
  return el("article", { class: "sd-q" + (many ? " many" : ""), "data-model": q.model_id, "aria-label": q.article },
    el("div", { class: "sd-faces" }, el("div", { class: "sd-card" }, sameFace(q, sd.base, tr("New arrival"))),
      q.cards.map((c) => el("div", { class: "sd-card" }, sameFace(c, sd.base, tr("On this card now"), Number(c.count) || 1), many ? same(c) : null))),
    el("div", { class: "sd-ask" },
      el("p", { text: tr("Asked because {why}.", { why: sameWhy(q.reasons) }) }),
      el("p", { class: "form-err", role: "alert", hidden: fault ? null : true, text: fault || "" }),
      el("div", { class: "sd-answers" }, many ? null : same(q.cards[0]),
        el("button", { type: "button", class: "btn", "data-apart": q.model_id, disabled: busy, "aria-label": tr("Keep apart") + ": " + q.article,
          onclick: () => sameAnswer(q, "apart"), text: tr("Keep apart") }))));
}
function sameLately(l, sd) {
  const said = blank(l.with_article) ? tr(l.answer === "join" ? "{a}: same design" : "{a}: kept apart", { a: l.article })
    : tr(l.answer === "join" ? "{a}: same design as {b}" : "{a}: kept apart from {b}", { a: l.article, b: l.with_article });
  const fault = sd.fault && sd.fault.id === "log " + l.log_id ? sd.fault.text : null;
  return el("li", { "data-log": l.log_id },
    el("span", { class: "sd-said" }, said, el("span", { class: "small", text: [l.actor, fmtDate(l.at)].filter((x) => !blank(x)).join(", ") }),
      fault ? el("span", { class: "form-err", role: "alert", text: fault }) : null),
    l.can_undo ? el("button", { type: "button", class: "btn", "data-undo": l.log_id, disabled: sd.busy ? true : null, "aria-label": tr("Undo: {a}", { a: said }),
      onclick: () => sameAnswer(l, "undo"), text: tr("Undo") }) : null);
}
function drawSame() {
  const host = $("#sd-host"), sd = S.sd;
  if (!host || S.locked) return;
  host.innerHTML = "";
  if (!sd || !sd.open || !S.rights.manage || !(sd.open.length || sd.lately.length)) return;
  if (sd.open.length) host.append(el("section", { class: "sd", "aria-labelledby": "sd-title" },
    el("h2", { class: "h2", id: "sd-title", tabindex: "-1" }, tr("Same design?"), " ", el("span", { class: "n", text: String(sd.open.length) })),
    el("p", { class: "rv-lede", text: tr("New arrivals that may be a version of a design we have. Same design: one card in the Catalogue, with a button for each version. Keep apart: a card of its own. Stock and prices do not change.") }),
    sd.open.map((q) => sameQuestion(q, sd))));
  if (sd.lately.length) host.append(el("section", { class: "sd", "aria-labelledby": "sd-lately" },
    el("h2", { class: "h2", id: "sd-lately", tabindex: "-1", text: tr("Latest answers") }), el("ul", { class: "sd-list" }, sd.lately.map((l) => sameLately(l, sd)))));
}
async function sameAnswer(q, answer, card) {
  const sd = S.sd;
  if (!sd || sd.busy || S.locked) return;
  const undo = answer === "undo", id = undo ? "log " + q.log_id : q.model_id;
  sd.busy = id; sd.fault = null; ++sdSeq;        // a list asked for before this answer is out of date
  drawSame();
  let text = null;
  try {
    const doc = await api("design_decide", undo ? { model_id: q.model_id, answer, log_id: q.log_id } : answer === "join" ? { model_id: q.model_id, answer, with: card.model_id } : { model_id: q.model_id, answer });
    if (S.locked || S.sd !== sd) return;
    ++sdSeq;                                     // and so is one asked for while it was on its way
    sameTake(sd, doc);
    toast(tr(undo ? "Answer undone." : answer === "join" ? "One card now." : "Kept apart."));
  } catch (e) {
    if (S.locked || S.sd !== sd) return;
    text = e.message; ++sdSeq;
    if (e.status === 409) {                      // answered on another device, or changed: what stands now, with the reason
      try { const doc = await api("designs"); if (S.locked || S.sd !== sd) return; sameTake(sd, doc); } catch (x) { if (S.locked || S.sd !== sd) return; }
    }
    const still = undo ? sd.lately.some((l) => "log " + l.log_id === id) : sd.open.some((o) => o.model_id === id);
    if (still) sd.fault = { id, text }; else toast(text, true);
  }
  sd.busy = null;
  countReviews(); drawReviews(); drawSame();
  if ($("#sd-host") && !touchDevice()) {         // the keyboard stays in the section: the same question, else the next heading
    const again = text && (undo ? document.querySelector('[data-undo="' + q.log_id + '"]') : [...document.querySelectorAll("[data-apart]")].find((n) => n.getAttribute("data-apart") === q.model_id));
    const n = again || document.querySelector("#sd-host [data-same]") || $("#sd-lately") || $("#tab-review");
    if (n) n.focus();
  }
}
