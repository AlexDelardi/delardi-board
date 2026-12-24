/* Delardi Performance — rules.js
   "Whose sale it is": the rules that decide how a ticket is counted. A rule either leaves a sale out of the retail
   basis (by the client, or by words in the ticket's note) or gives it to another person (by words in the note). The
   screen lists them in plain sentences, each with the tickets of the last 12 months it decides; a holder of the edit
   right adds one with a short form and removes one, both after a Confirm: a rule moves past months too, and pay. It is reached from the foot of the Inputs screen
   (#/rules), not from the tab bar. One document (perf_rules); the rules hold client references and names, shown only
   to people who may see Performance, like the ticket list. */
Object.assign(RU, {
  "The rule is not removed.": "Правило не удалено.",
  "Whose sale it is": "Чья это продажа",
  "Back to Inputs": "Назад во «Вводные»",
  "Loading the rules…": "Загружаю правила…",
  "These rules decide how a ticket is counted: whether it is a retail sale, and who sold it. A rule works on every ticket at once, old and new.":
    "Эти правила определяют, как учитывается чек: розничная ли это продажа и кто её сделал. Правило сразу действует на все чеки, старые и новые.",
  "You can look at the rules. Changing them needs the right to edit Performance. Ask the administrator.":
    "Вы можете смотреть правила. Чтобы менять их, нужно право изменять показатели. Обратитесь к администратору.",
  "Left out of retail": "Не входит в розницу",
  "Given to another person": "Продажа записывается на другого",
  "No rule leaves a sale out of retail.": "Правил, исключающих продажу из розницы, нет.",
  "No rule gives a sale to another person.": "Правил, передающих продажу другому человеку, нет.",
  "Sales to client {code} are left out of retail ({why}).": "Продажи клиенту {code} не входят в розницу ({why}).",
  "Sales to client {code} ({name}) are left out of retail ({why}).": "Продажи клиенту {code} ({name}) не входят в розницу ({why}).",
  "A note containing «{words}» leaves the sale out of retail ({why}).": "Примечание со словами «{words}» исключает продажу из розницы ({why}).",
  "A note containing «{words}» gives the sale to {person}.": "Примечание со словами «{words}» записывает продажу на: {person}.",
  "It decides {n} in the last 12 months.": "Определяет {n} за последние 12 месяцев.",
  "It decides no ticket in the last 12 months.": "За последние 12 месяцев не определило ни одного чека.",
  "Added by {who}, {when}.": "Добавил(а): {who}, {when}.",
  "Reason: {t}": "Причина: {t}",
  "This person is no longer on the list of salespeople.": "Этого человека больше нет в списке продавцов.",
  "Remove rule": "Убрать правило",
  "Remove this rule?": "Убрать это правило?",
  "Removing it changes {n} of the last 12 months: each is counted without it.": "Если его убрать, изменится учёт чеков за последние 12 месяцев: {n}. Каждый будет учитываться без него.",
  "Removing it changes no ticket of the last 12 months.": "Если его убрать, ни один чек за последние 12 месяцев не изменится.",
  "The change is at once and reaches past months too, not only the current one.": "Изменение действует сразу и касается и прошлых месяцев, не только текущего.",
  "It also reaches months with a payout already marked as paid: {m}. Their figures change; the amounts paid stay as typed.": "Оно касается и месяцев с уже отмеченной выплатой: {m}. Их цифры изменятся; выплаченные суммы останутся как введены.",
  "The rule is removed.": "Правило убрано.",
  "Corrected by hand": "Исправлено вручную",
  "{n} corrected by hand, {m} of them sold in the last 12 months. A correction goes before any rule.": "Исправлено вручную: {n}, из них продано за последние 12 месяцев: {m}. Исправление важнее любого правила.",
  "No ticket is corrected by hand.": "Вручную не исправлен ни один чек.",
  "One ticket is corrected with Correct, in the ticket list of the Month screen.": "Один чек исправляется кнопкой «Исправить» в списке чеков на экране «Месяц».",
  "Open the Month screen": "Открыть экран «Месяц»",
  "Add a rule": "Добавить правило",
  "What the rule does": "Что делает правило",
  "Leaves a client's sales out of retail": "Исключает продажи клиенту из розницы",
  "Leaves a sale out of retail by words in its note": "Исключает продажу из розницы по словам в примечании",
  "Gives a sale to another person by words in its note": "Записывает продажу на другого по словам в примечании",
  "Client reference": "Код клиента",
  "Words in the note": "Слова в примечании",
  "At least 3 characters. Capital and small letters count as the same.": "Не меньше 3 знаков. Заглавные и строчные буквы не различаются.",
  "Why it is left out": "Почему не входит в розницу",
  "Who sold it": "Кто продал",
  "Reason (optional)": "Причина (необязательно)",
  "Add rule": "Добавить правило", "Add this rule?": "Добавить это правило?",
  "How many tickets it changes is said once it is added.": "Сколько чеков оно меняет, будет сказано после добавления.",
  "Where a payout is already marked as paid the figures change as well; the amounts paid stay as typed.": "Где выплата уже отмечена, цифры тоже изменятся; выплаченные суммы останутся как введены.",
  "It is not certain that the rule is removed.": "Неизвестно, удалено ли правило.",
  "Adding…": "Добавляю…",
  "Choose what the rule does.": "Выберите, что делает правило.",
  "Type the client's reference.": "Введите код клиента.",
  "The words must be at least 3 characters long.": "Слов должно быть не меньше 3 знаков.",
  "The words cannot contain %, _ or \\.": "В словах не должно быть знаков %, _ и \\.",
  "The words can be at most 80 characters.": "Слов может быть не больше 80 знаков.",
  "The reason can be at most 200 characters.": "Причина может быть не длиннее 200 знаков.",
  "Choose why the sale is left out of retail.": "Выберите, почему продажа не входит в розницу.",
  "Choose the person from the list.": "Выберите человека из списка.",
  "Choose what kind of rule it is.": "Выберите вид правила.",
  "There is already a rule for that.": "Такое правило уже есть.",
  "That rule was not found. Open the list again.": "Правило не найдено. Откройте список ещё раз.",
  "The rule is added. It changes {n} of the last 12 months, past months included, at once.": "Правило добавлено. Оно сразу меняет {n} за последние 12 месяцев, в том числе в прошлых месяцах.",
  "The rule is added. It changes no ticket of the last 12 months; it counts every matching ticket from now on, old ones too.": "Правило добавлено. За последние 12 месяцев оно не меняет ни одного чека; теперь оно учитывает каждый подходящий чек, и старые тоже.",
  "Nobody can be named yet. A person needs the Sells tick in Access. Ask the administrator.":
    "Пока некого выбрать. Человеку нужна отметка «Продаёт» в «Доступе». Обратитесь к администратору.",
  "Some sales are left out of retail, or counted for another person, by rule.": "Некоторые продажи по правилам не входят в розницу или записываются на другого человека.",
  "See the rules": "Посмотреть правила",
});

const WS_BASES = ["founder", "trade", "staff", "cost_transfer", "other"];
const wsBlankForm = () => ({ kind: "", pattern: "", basis: "", person: "", note: "", err: null, bad: null, busy: false });   // bad: the box the reason is about
// Typed in the add form and not sent: asked about before every way out (saving.js typingDirty).
function rulesDirty() {
  const f = S.ruleForm;
  return !!f && !f.busy && S.screen === "rules" && (f.pattern.trim() !== "" || f.note.trim() !== "");
}
// One rule as a sentence.
function wsSentence(list, r) {
  if (list === "seller") return oneStop(tr("A note containing «{words}» gives the sale to {person}.", { words: r.pattern, person: r.seller_name || r.seller }));
  const why = basisWord(r.basis).toLowerCase();
  if (r.kind === "client") return blank(r.client_name) ? tr("Sales to client {code} are left out of retail ({why}).", { code: r.pattern, why })
    : tr("Sales to client {code} ({name}) are left out of retail ({why}).", { code: r.pattern, name: r.client_name, why });
  return tr("A note containing «{words}» leaves the sale out of retail ({why}).", { words: r.pattern, why });
}
const wsDecides = (n) => (num(n) > 0 ? tr("It decides {n} in the last 12 months.", { n: pl(num(n), "ticket") }) : tr("It decides no ticket in the last 12 months."));
// After a rule was added or removed every figure built from the tickets is out of date: the month, the year, the
// brands and the Inputs month are asked for again (the month at once, the others when next shown).
const wsMoved = () => markOld("monthDoc", "yearDoc", "brandDoc", "inDoc");
function wsTake(d) {
  wsMoved();
  S.rulesDoc = { key: "rules", doc: null, err: null, at: 0, old: false, busy: false };
  docPut("rulesDoc", d);
  if (S.monthDoc) docLoad("monthDoc");
  renderAll();
}
const wsGoing = { busy: false };      // a rule is being removed: the other Remove buttons are off (saving.js saveRun)
async function wsRemove(list, r) {
  // what changes, in plain words: the tickets of the last 12 months, and that past months (paid ones too) change at once
  const paid = num(r.paid_months);
  const yes = await kitConfirm({ title: tr("Remove this rule?"),
    body: [wsSentence(list, r), num(r.tickets) > 0 ? tr("Removing it changes {n} of the last 12 months: each is counted without it.", { n: pl(num(r.tickets), "ticket") })
      : tr("Removing it changes no ticket of the last 12 months."),
      tr("The change is at once and reaches past months too, not only the current one."),
      paid > 0 ? tr("It also reaches months with a payout already marked as paid: {m}. Their figures change; the amounts paid stay as typed.", { m: pl(paid, "month") }) : null].filter(Boolean),
    ok: tr("Remove rule"), danger: true, lang: LANG });
  if (!yes || S.locked || wsGoing.busy) return;
  const gone = (d) => { if (S.ruleForm) S.ruleForm.err = S.ruleForm.bad = null; wsTake(d); };
  saveRun(wsGoing, { action: "rule_remove", body: { list, id: r.id }, took: (d) => { gone(d); toast(tr("The rule is removed.")); },
    // Not removed, removed by somebody else meanwhile, or removed with the answer lost: the list is read again, it knows.
    failed: async (e) => {
      const not = () => toastStay(tr("The rule is not removed.") + " " + e.message);
      if (e.status === 403) { renderAll(); not(); return; }
      wsGoing.busy = true;
      renderAll();
      let d = null, why = null;
      try { d = await api("rules", {}); } catch (x) { why = x.raw || x.message; }
      wsGoing.busy = false;
      if (S.locked) return;
      const there = d && (d[list] || []).some((x) => x.id === r.id);
      if (d && !there) gone(d);
      else {
        if (d) docPut("rulesDoc", d); else { if (S.rulesDoc) S.rulesDoc.err = why; wsMoved(); }
        renderAll();
      }
      if (there || e.status === 409) not();
      else if (d) toast(tr("The rule is removed."));
      else toastStay((e.status ? e.message : tr("No answer came.")) + " " + tr("It is not certain that the rule is removed."));
    } });
}
async function wsAdd() {
  const f = S.ruleForm;
  if (!f || f.busy) return;
  // refused: why, and the box it is about, marked and with the focus
  const fail = (m, id) => { f.err = m; f.bad = id; renderAll(); const n = $("#ws-err"), box = document.getElementById(id); if (box) box.focus(); if (n) n.scrollIntoView({ block: "nearest" }); };
  const words = f.pattern.trim();
  if (!f.kind) return fail("Choose what the rule does.", "ws-kind");
  if (f.kind === "client" && !words) return fail("Type the client's reference.", "ws-pattern");
  if (f.kind !== "client" && words.length < 3) return fail("The words must be at least 3 characters long.", "ws-pattern");
  if (f.kind !== "client" && /[%_\\]/.test(words)) return fail("The words cannot contain %, _ or \\.", "ws-pattern");
  if (f.kind !== "seller" && !f.basis) return fail("Choose why the sale is left out of retail.", "ws-basis");
  if (f.kind === "seller" && !f.person) return fail("Choose the person from the list.", "ws-person");
  const rule = f.kind === "seller" ? { kind: f.kind, pattern: words, person_id: f.person } : { kind: f.kind, pattern: words, basis: f.basis, note: f.note.trim() || null };
  f.err = f.bad = null;
  // past months and pay move: asked first, like Remove. How many tickets it is about only the service can tell, once the rule is there
  const who = ((S.rulesDoc && S.rulesDoc.doc && S.rulesDoc.doc.people) || []).find((p) => p.person_id === f.person);
  const yes = await kitConfirm({ title: tr("Add this rule?"),
    body: [wsSentence(f.kind === "seller" ? "seller" : "basis", { kind: f.kind, pattern: words, basis: f.basis, seller_name: who ? who.label : "" }), tr("How many tickets it changes is said once it is added."),
      tr("The change is at once and reaches past months too, not only the current one."), tr("Where a payout is already marked as paid the figures change as well; the amounts paid stay as typed.")],
    ok: tr("Add rule"), lang: LANG });
  if (!yes || S.locked || !S.canEdit || S.screen !== "rules" || S.ruleForm !== f || f.busy) return;
  saveRun(f, { action: "rule_add", body: { rule }, took: (d) => {
    const made = (f.kind === "seller" ? d.seller : d.basis.filter((x) => x.kind === f.kind)).find((x) => String(x.pattern).toLowerCase() === words.toLowerCase());
    S.ruleForm = wsBlankForm();
    wsTake(d);
    toast(made && num(made.tickets) > 0 ? tr("The rule is added. It changes {n} of the last 12 months, past months included, at once.", { n: pl(num(made.tickets), "ticket") })
      : tr("The rule is added. It changes no ticket of the last 12 months; it counts every matching ticket from now on, old ones too."));
  }, failed: (e) => {
    // "already a rule" may be this very one, added when an answer was lost: the list is read again and shows it
    if (/already a rule/.test(e.raw || "") && S.rulesDoc && !S.rulesDoc.busy) docLoad("rulesDoc");
    if (e.status === 409 || !e.status) wsMoved();
    if (e.status === 409) f.bad = f.kind === "seller" && /person/.test(e.raw || "") ? "ws-person" : "ws-pattern";
    refused(e);
    if (e.status !== 403) focusWhy($("#ws-err"), f.bad && document.getElementById(f.bad));
  } });
}
function wsList(id, list, rows, emptyText, canEdit) {
  if (!rows.length) return el("p", { class: "ws-none", id: id + "-none", text: tr(emptyText) });
  return el("ul", { class: "ws-list", id }, rows.map((r) => el("li", { "data-id": String(r.id), "data-kind": list === "seller" ? "seller" : r.kind },
    el("div", { class: "ws-text" },
      el("p", { class: "ws-what", text: wsSentence(list, r) }),
      el("p", { class: "small ws-meta" }, wsDecides(r.tickets),
        blank(r.note) ? null : " " + tr("Reason: {t}", { t: r.note }) + (/[.!?…]$/.test(String(r.note).trim()) ? "" : "."),   // a typed reason ends its own sentence
        blank(r.added_by) ? null : " " + tr("Added by {who}, {when}.", { who: r.added_by, when: fmtDate(r.added_at) }),
        list === "seller" && r.on_list === false ? " " + tr("This person is no longer on the list of salespeople.") : null)),
    canEdit ? el("button", { type: "button", class: "btn quiet ws-remove", disabled: wsGoing.busy ? true : null, "aria-label": tr("Remove rule") + ": " + wsSentence(list, r), onclick: () => wsRemove(list, r), text: tr("Remove") }) : null)));
}
function wsForm(d) {
  if (!S.ruleForm) S.ruleForm = wsBlankForm();
  const f = S.ruleForm, people = d.people || [];
  const keep = (key, redraw) => (e) => { f[key] = e.target.value; if (f.bad === e.target.id) f.bad = null; markInvalid(e.target, false); if (redraw) { f.err = null; renderAll(); const n = document.getElementById(e.target.id); if (n) n.focus(); } };
  const field = (id, label, node, hint) => el("label", { class: "field", for: id }, el("span", { class: "lbl", text: tr(label) }), node, hint ? el("span", { class: "small", text: tr(hint) }) : null);
  const kinds = [["client", "Leaves a client's sales out of retail"], ["note", "Leaves a sale out of retail by words in its note"], ["seller", "Gives a sale to another person by words in its note"]];
  const pick = (id, key, opts) => el("select", { id, onchange: keep(key) }, el("option", { value: "", text: tr("Choose…") }), opts.map(([v, label]) => el("option", { value: v, selected: f[key] === v ? true : null, text: label })));
  const words = () => el("input", { type: "text", id: "ws-pattern", maxlength: "80", autocomplete: "off", spellcheck: "false", value: f.pattern, oninput: keep("pattern") });
  const form = el("form", { id: "ws-form", class: "ws-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); wsAdd(); } }, el("fieldset", { class: "whole", disabled: f.busy ? true : null },
    el("div", { class: "ws-fields" },
      field("ws-kind", "What the rule does", [el("select", { id: "ws-kind", onchange: keep("kind", true) }, el("option", { value: "", text: tr("Choose…") }),
        kinds.map(([v, label]) => el("option", { value: v, selected: f.kind === v ? true : null, text: tr(label) }))),
        f.kind ? el("span", { class: "small ws-kind-full", "aria-hidden": "true", text: tr(kinds.find(([v]) => v === f.kind)[1]) + "." }) : null]),
      f.kind === "client" ? field("ws-pattern", "Client reference", el("input", { type: "text", id: "ws-pattern", maxlength: "20", autocomplete: "off", spellcheck: "false", placeholder: "DLD-…", value: f.pattern, oninput: keep("pattern") })) : null,
      f.kind === "note" || f.kind === "seller" ? field("ws-pattern", "Words in the note", words(), "At least 3 characters. Capital and small letters count as the same.") : null,
      f.kind === "client" || f.kind === "note" ? field("ws-basis", "Why it is left out", pick("ws-basis", "basis", WS_BASES.map((b) => [b, basisWord(b)]))) : null,
      f.kind === "seller" ? field("ws-person", "Who sold it", pick("ws-person", "person", people.map((p) => [p.person_id, p.label]))) : null,
      f.kind === "client" || f.kind === "note" ? field("ws-note", "Reason (optional)", el("input", { type: "text", id: "ws-note", maxlength: "200", autocomplete: "off", value: f.note, oninput: keep("note") })) : null),
    f.kind === "seller" && !people.length ? el("p", { class: "notice", id: "ws-nobody", text: tr("Nobody can be named yet. A person needs the Sells tick in Access. Ask the administrator.") }) : null,
    el("p", { class: "form-err", id: "ws-err", role: "alert", tabindex: "-1", hidden: f.err ? null : true, text: f.err ? tr(f.err) : "" }),
    el("button", { type: "submit", class: "btn primary", id: "ws-add", disabled: f.busy ? true : null, text: f.busy ? tr("Adding…") : tr("Add rule") })));
  if (f.bad) markInvalid(form.querySelector("#" + f.bad), true);
  return form;
}
function renderRules(main) {
  const st = need("rulesDoc", "rules"), broken = !!(st.doc && st.err);
  const sec = el("section", { class: "screen", id: "screen-rules" },
    el("p", { class: "ws-back" }, el("a", { class: "btn", id: "ws-back", href: "#/inputs", onclick: tabGo, text: "‹ " + tr("Back to Inputs") })),
    pageTop({ title: tr("Whose sale it is"), tools: broken ? freshBox(st) : null }));      // the list could not be read again: from when it is, and Refresh
  main.append(sec);
  if (pending(sec, st, "Loading the rules…")) return;
  const d = st.doc, canEdit = S.canEdit;
  const byHand = frame(tr("Corrected by hand"), null, [
    el("p", { id: "ws-marks", text: num(d.marks) > 0 ? tr("{n} corrected by hand, {m} of them sold in the last 12 months. A correction goes before any rule.", { n: pl(num(d.marks), "ticket"), m: fmtNum(d.marks_recent) })
      : tr("No ticket is corrected by hand.") }),
    el("p", { class: "note", text: tr("One ticket is corrected with Correct, in the ticket list of the Month screen.") }),
    el("p", { class: "ws-month" }, el("a", { class: "btn", href: "#/month", id: "ws-to-month", onclick: tabGo, text: tr("Open the Month screen") }))]);
  // (a plain append takes no null: it is left out first)
  sec.append(...[freshErr(st),
    el("p", { class: "ws-intro", id: "ws-intro", text: tr("These rules decide how a ticket is counted: whether it is a retail sale, and who sold it. A rule works on every ticket at once, old and new.") }),
    canEdit ? null : el("p", { class: "notice", id: "ws-readonly", text: tr("You can look at the rules. Changing them needs the right to edit Performance. Ask the administrator.") }),
    pair(frame(tr("Left out of retail"), null, wsList("ws-basis-list", "basis", d.basis || [], "No rule leaves a sale out of retail.", canEdit)),
      frame(tr("Given to another person"), null, wsList("ws-seller-list", "seller", d.seller || [], "No rule gives a sale to another person.", canEdit))),
    canEdit ? pair(byHand, frame(tr("Add a rule"), null, wsForm(d))) : byHand].filter(Boolean));
}
// The way in, at the foot of the Inputs screen and under "Left out of the retail basis" on the Month screen.
function rulesLink(id) {
  return el("p", { class: "ws-foot", id }, el("span", { class: "small", text: tr("Some sales are left out of retail, or counted for another person, by rule.") }), " ",
    el("a", { class: "btn", id: id + "-go", href: "#/rules", onclick: tabGo, text: id === "in-rules" ? tr("Whose sale it is") : tr("See the rules") }));
}
