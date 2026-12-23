/* ===========================================================================
   The posting outcome: its words and its drawing. The rules (what is frozen, sent, known, refused, searched, compared,
   handed off and closed) are outcome.js; nothing here decides anything. What the rest of the till calls:
   - refusalBox(): why the last attempt was not posted (payment and review); null when there is nothing to say;
   - refusalAbout(): the piece that refusal is about, while posting the sale as it stands would be refused again;
   - renderFrozen(main): the review of a sale whose outcome is not known; outcomeBox(a): its panel, #post-outcome;
   - outcomeInView(): brings a panel not seen before into view (both stand across the top of the screen);
   - askBox(a): the panel of a sale sent under a reference while the till asks the server about it (attempt.js);
   - checkBand() over Tickets (#check-band), caseBand() and lostLine() over the sale (#case-band, #oc-lost, and #oc-settled:
     what became of a frozen sale that left the screen);
   - compareTable(subj, doc): a ticket beside the sale; summaryLine(a): what a check found, for the hand-off's question;
   - redrawOutcome(): draws again whichever of them is on screen. It finds them by those ids, the box inside #screen-review.
   ========================================================================= */
Object.assign(RU, {
  "Sending": "Отправка",
  "Sending the sale… Do not post it again and do not close this page.": "Отправляем продажу… Не проводите её повторно и не закрывайте страницу.",
  "Sale status unknown.": "Статус продажи неизвестен.",
  "Status unknown": "Статус неизвестен",
  "Do not post it again until Tickets has been checked.": "Не проводите продажу повторно, пока не проверите Чеки.",
  "Not posted. No payment was recorded.": "Не проведено. Оплата не записана.",
  "The sale can be changed and posted again.": "Продажу можно изменить и провести снова.",
  "Go back to the sale and remove this piece.": "Вернитесь к продаже и уберите это изделие.",
  "Still on the sale: {what}.": "Осталось в продаже: {what}.",
  "In the sale": "В продаже",
  "In Inventory": "На Складе",
  "Not in stock": "Нет в наличии",
  "This tab could not keep a copy of the sale, so it was not sent. Nothing was posted.":
    "Вкладка не смогла сохранить копию продажи, поэтому она не отправлена. Ничего не проведено.",
  "No answer came within 30 seconds.": "Ответа не было 30 секунд.",
  "The connection was lost before an answer came.": "Связь прервалась до ответа.",
  "The server answered with an error ({n}).": "Сервер ответил ошибкой ({n}).",
  "The server took too long to answer ({n}).": "Сервер не успел ответить ({n}).",
  "The till did not recognise the answer ({n}).": "Касса не распознала ответ ({n}).",
  "The answer could not be read.": "Ответ не удалось прочитать.",
  "The answer did not match this sale.": "Ответ не соответствует этой продаже.",
  "The page was reloaded or locked while the sale was being sent.": "Страница была обновлена или заблокирована во время отправки продажи.",
  "Sent by {name}, {when}.": "Отправил(а) {name}, {when}.",
  "Handed off by {name}, {when}.": "Передал(а) {name}, {when}.",
  "Check Tickets": "Проверить Чеки",
  "Check Tickets again": "Проверить Чеки ещё раз",
  "Retry": "Повторить",
  "Hand off unresolved sale": "Передать нерешённую продажу",
  "Discard this test sale": "Удалить эту тестовую продажу",
  "Switch back to {mode} to check": "Вернуть режим «{mode}», чтобы проверить",
  "The till is now in {now}; this sale was sent in {then}. It can be checked only in {then}.":
    "Касса сейчас в режиме «{now}», а продажа отправлена в режиме «{then}». Проверить её можно только в режиме «{then}».",
  "Your account cannot look up sales. Ask a manager to check Tickets.": "Ваша учётная запись не может просматривать продажи. Попросите управляющего проверить Чеки.",
  "This sale was sent and cannot be changed until its outcome is known.": "Продажа отправлена, и её нельзя изменить, пока неизвестен результат.",
  "A sale by {name}": "Продажа: {name}",
  "The sale as it was sent, read-only. It is not posted again from here.": "Продажа в том виде, в каком была отправлена, только просмотр. Отсюда она повторно не проводится.",
  "A sale by {name} has an unknown status.": "Статус продажи, которую отправил(а) {name}, неизвестен.",
  "A new sale can start once someone with Manage the till has checked Tickets or handed it off.":
    "Новую продажу можно начать, когда сотрудник с правом управления кассой проверит Чеки или передаст её.",
  "Checking Tickets…": "Проверяем Чеки…",
  "The check could not finish: {e}": "Проверка не завершилась: {e}",
  "The list of tickets could not be read.": "Список чеков не удалось прочитать.",
  "The list of tickets changed while it was read.": "Список чеков изменился во время чтения.",
  "Ticket {no} could not be read.": "Чек {no} не удалось прочитать.",
  "{n} read since {d}; {m} with the same total.": "Прочитано {n} начиная с {d}; с той же суммой: {m}.",
  "No ticket agrees with this sale.": "Ни один чек не совпадает с этой продажей.",
  "One ticket agrees with this sale: {no}.": "С этой продажей совпадает один чек: {no}.",
  "{n} agree with this sale, so the till cannot tell which one it is.": "С этой продажей совпадают {n}, поэтому касса не может определить, какой из них её.",
  "agrees": "совпадает",
  "differs": "расходится",
  "This is the sale: {no}": "Это та продажа: {no}",
  "Is {no} this sale?": "{no} — это та продажа?",
  "The ticket agrees with this sale in every point. The till reads it once more, then clears this sale and shows that receipt.":
    "Чек совпадает с этой продажей во всём. Касса прочитает его ещё раз, затем очистит продажу и покажет этот чек.",
  "Nothing is posted again.": "Повторно ничего не проводится.",
  "Yes, this is the sale": "Да, это та продажа",
  "Ticket {no} could not be read again: {e}": "Чек {no} не удалось прочитать повторно: {e}",
  "Ticket {no} has been voided. It cannot be this sale.": "Чек {no} аннулирован. Это не может быть та продажа.",
  "Ticket {no} is not a till sale of the same mode.": "Чек {no} — не продажа этой кассы в том же режиме.",
  "Ticket {no} no longer agrees with this sale.": "Чек {no} больше не совпадает с этой продажей.",
  "Pieces": "Изделия",
  "Suspended sale #{n} could not be read: {e}": "Отложенную продажу №{n} не удалось прочитать: {e}",
  "Suspended sale #{n} is no longer on file. That does not prove this sale was posted.":
    "Отложенной продажи №{n} больше нет. Это не доказывает, что продажа проведена.",
  "Suspended sale #{n} is on file but differs from this sale. That does not prove anything about this sale.":
    "Отложенная продажа №{n} есть, но отличается от этой продажи. Это ничего не доказывает.",
  "Suspended sale #{n} belongs to {mode}: it can be read only in that mode.": "Отложенная продажа №{n} относится к режиму «{mode}»: прочитать её можно только в этом режиме.",
  "Suspended sale #{n} is kept with this sale; it is not re-created or cancelled.": "Отложенная продажа №{n} хранится с этой продажей; она не создаётся заново и не отменяется.",
  "Hand off this unresolved sale?": "Передать эту нерешённую продажу?",
  "The sale moves to an open case with unknown status, kept in this tab, and the till is free for a new sale. The case is never posted again.":
    "Продажа переходит в открытый случай с неизвестным статусом (хранится в этой вкладке), и касса свободна для новой продажи. Случай повторно не проводится.",
  "Hand off the case": "Передать случай",
  "This tab could not keep the case, so the sale stays here.": "Вкладка не смогла сохранить случай, поэтому продажа остаётся здесь.",
  "Discard this test sale?": "Удалить эту тестовую продажу?",
  "The till is freed for a new sale. Nothing is sent again; a test ticket, if one was made, stays in Tickets.":
    "Касса освобождается для новой продажи. Повторно ничего не отправляется; тестовый чек, если он появился, остаётся в Чеках.",
  "Checking": "Проверка",
  "{pieces} · total {x} so'm": "{pieces} · итого {x} сум",
  "Back to the sale": "Вернуться к продаже",
  "Compare with this sale": "Сравнить с этой продажей",
  "Hide the comparison": "Скрыть сравнение",
  "This sale": "Эта продажа",
  "This ticket": "Этот чек",
  "Differs": "Расходится",
  "Agrees with the sale in every point.": "Совпадает с продажей во всём.",
  "Differs from the sale in {n}.": "Расходится с продажей: {n}.",
  "Close the case": "Закрыть случай",
  "Close the case?": "Закрыть случай?",
  "Why is it closed?": "Почему случай закрывается?",
  "Found in Tickets": "Найдена в Чеках",
  "The sale never happened, the client left": "Продажи не было, клиент ушёл",
  "Other": "Другое",
  "Choose why the case is closed.": "Выберите, почему случай закрывается.",
  "Closing takes the case off this till. Nothing is posted, and nothing changes in Tickets.":
    "Закрытие убирает случай с этой кассы. Ничего не проводится, и в Чеках ничего не меняется.",
  "Case closed: {r}.": "Случай закрыт: {r}.",
  "Test sale.": "Тестовая продажа.",
  "Sent in {mode}: it can be checked only in that mode.": "Отправлена в режиме «{mode}»: проверить можно только в этом режиме.",
  "Piece {s} is not in stock. It may have been sold by the unknown sale or by another sale. Check Tickets.":
    "Изделия {s} нет в наличии. Возможно, его продала продажа с неизвестным статусом или другая продажа. Проверьте Чеки.",
  "Part of a sale with unknown status: check Tickets first.": "Входит в продажу с неизвестным статусом: сначала проверьте Чеки.",
  "Leave the review?": "Уйти с проверки?",
  "This sale's status is unknown. It stays frozen and comes back under New sale.": "Статус этой продажи неизвестен. Она остаётся замороженной и вернётся во вкладке «Новая продажа».",
  "A sale with unknown status is kept in this tab. If the tab is closed it is lost: check Tickets before entering it again.":
    "Продажа с неизвестным статусом хранится в этой вкладке. Если закрыть вкладку, она пропадёт: проверьте Чеки, прежде чем вводить её снова.",
  "Load the receipt again": "Загрузить чек ещё раз",
  // review fixes
  // UX-03
  "Entered by {name}: this page cannot confirm that this is {account}. Another cashier may have sold the same piece, so this ticket is not taken as this sale.":
    "Провёл(а) {name}: страница не может подтвердить, что это {account}. Это изделие мог продать другой кассир, поэтому этот чек не принимается за эту продажу.",
  "Operator unverified": "Кассир не подтверждён",
  "Client not shown (no Clients right)": "Клиент не показан (нет права на клиентов)",
  "Suspended sale #{n} is still on file and agrees with this sale in pieces, prices, discounts, sellers and client.":
    "Отложенная продажа №{n} на месте и совпадает с этой продажей по изделиям, ценам, скидкам, продавцам и клиенту.",
  "Differs in: {what}.": "Расходится: {what}.",
  "the pieces": "изделия", "the prices": "цены", "the discount": "скидка", "the sellers": "продавцы", "the client": "клиент",
  "Suspended sale #{n} is still on file and agrees with this sale in {what}.": "Отложенная продажа №{n} на месте и совпадает с этой продажей по {what}.",
  "Suspended sale #{n} is still on file.": "Отложенная продажа №{n} на месте.",
  "Could not be compared: {what}.": "Не удалось сравнить: {what}.",
  "Another sale refused when the session ended is kept in this tab for this account. It comes back at the next sign-in.":
    "Ещё одна продажа, отклонённая при окончании сеанса, сохранена в этой вкладке для этой учётной записи. Она вернётся при следующем входе.",
  "Another sale refused when the session ended is still kept in this tab. It comes back at a sign-in with no other sale on screen.":
    "Ещё одна продажа, отклонённая при окончании сеанса, по-прежнему сохранена в этой вкладке. Она вернётся при входе, когда на экране нет другой продажи.",
  "This account cannot read suspended sales.": "Эта учётная запись не может открывать отложенные продажи.",
  // step B: the till asks the server by itself (attempt.js)
  "Checking whether the sale was posted…": "Проверяем, проведена ли продажа…",
  "The sale stays frozen until the answer comes. Do not enter it again and do not close this page.":
    "Продажа заморожена, пока не придёт ответ. Не вводите её снова и не закрывайте страницу.",
  "It is not known yet whether this sale was posted.": "Пока неизвестно, проведена ли эта продажа.",
  "The till asks again by itself in a few seconds. Do not enter the sale again.": "Через несколько секунд касса спросит ещё раз сама. Не вводите продажу снова.",
  "The till asks again when the connection returns, or press Check again. Do not enter the sale again.":
    "Касса спросит ещё раз, когда появится связь, или нажмите «Проверить ещё раз». Не вводите продажу снова.",
  "Check again": "Проверить ещё раз",
  "The server is still working on this sale.": "Сервер ещё обрабатывает эту продажу.",
  "The till could not reach the server.": "Касса не смогла связаться с сервером.",
  "The server could not say whether the sale was posted ({n}).": "Сервер не смог ответить, проведена ли продажа ({n}).",
  "The server's answer could not be read.": "Ответ сервера не удалось прочитать.",
  "The server found a ticket with another total or mode, so the till does not take it for this sale.":
    "Сервер нашёл чек с другой суммой или в другом режиме, поэтому касса не принимает его за эту продажу.",
  "Your account cannot check this sale. Someone who can make sales or manage the till has to sign in here.":
    "Ваша учётная запись не может проверить эту продажу. Здесь должен войти сотрудник, который может проводить продажи или управлять кассой.",
  "The sale was not posted, but this tab could not keep it for {name}, so it stays here.":
    "Продажа не проведена, но вкладка не смогла сохранить её для сотрудника {name}, поэтому она остаётся здесь.",
  "Someone with Manage the till can look in Tickets or hand this sale off.": "Сотрудник с правом управления кассой может посмотреть Чеки или передать эту продажу.",
  "The session had ended when the sale was sent.": "Сеанс закончился до отправки продажи.",
  "The server did not accept the sale from this account.": "Сервер не принял продажу от этой учётной записи.",
  "Checked: this sale was not posted. You can post it again.": "Проверено: эта продажа не проведена. Её можно провести снова.",
  "This attempt was closed as not posted. Post the sale again.": "Эта попытка закрыта: продажа не проведена. Проведите продажу снова.",
  "This posting reference belongs to another sale.": "Этот номер отправки относится к другой продаже.",
  "The frozen sale was posted by the person who sent it: {name}.": "Замороженная продажа проведена. Её отправил(а) {name}.",
  "The sale was posted as {no} and has been voided since. It is not put back.": "Продажа была проведена, чек {no}, а потом аннулирована. На экран она не возвращается.",
  "The sale was posted as {no}, and that test ticket has been cleared since. It is not put back.": "Продажа была проведена, чек {no}, а потом этот тестовый чек удалён. На экран она не возвращается.",
  "Checked: the sale sent by {name} was not posted. It is kept in this tab and comes back when {name} signs in here.":
    "Проверено: продажа не проведена. Её отправил(а) {name}. Она сохранена в этой вкладке и вернётся, когда {name} войдёт здесь.",
  "Checked: the sale sent by {name} was not posted. It is kept in this tab and comes back when {name} signs in here while the till is in {mode}.":
    "Проверено: продажа не проведена. Её отправил(а) {name}. Она сохранена в этой вкладке и вернётся, когда {name} войдёт здесь, а касса будет в режиме «{mode}».",
  "Checked: this sale was not posted. It is kept in this tab. When the till is in {mode} again, reload the page and it comes back.":
    "Проверено: эта продажа не проведена. Она сохранена в этой вкладке. Когда касса снова будет в режиме «{mode}», обновите страницу, и продажа вернётся.",
  "The sale was posted: {no}.": "Продажа проведена: {no}.",
  "The sale was not posted. It is back under New sale.": "Продажа не проведена. Она снова открыта во вкладке «Новая продажа».",
  "A sale kept in this tab could not be read. If a sale was being sent, check Tickets before entering it again.":
    "Продажу, сохранённую в этой вкладке, не удалось прочитать. Если продажа отправлялась, проверьте Чеки, прежде чем вводить её снова.",
});
PL.unknownSale = { en: ["sale with unknown status", "sales with unknown status"],
  ru: ["продажа с неизвестным статусом", "продажи с неизвестным статусом", "продаж с неизвестным статусом"] };
PL.difference = { en: ["point", "points"], ru: ["пункт", "пункта", "пунктов"] };
PL.tkRead = { en: ["ticket", "tickets"], ru: ["чек", "чека", "чеков"] };

/* -------------------------------------------------------------- small parts */
const ocStamp = (iso) => fmtDate(iso) + " " + fmtTime(iso);
function ocBtn(id, text, onclick, cls) { return el("button", { type: "button", class: "btn" + (cls ? " " + cls : ""), id, onclick }, text); }
const WHY = {
  timeout: "No answer came within 30 seconds.",
  connection: "The connection was lost before an answer came.",
  late: "The server took too long to answer ({n}).",
  server: "The server answered with an error ({n}).",
  unexpected: "The till did not recognise the answer ({n}).",
  unreadable: "The answer could not be read.",
  mismatch: "The answer did not match this sale.",
  reloaded: "The page was reloaded or locked while the sale was being sent.",
  session: "The session had ended when the sale was sent.",
  forbidden: "The server did not accept the sale from this account.",
};
const whyText = (a) => (WHY[a.why] ? tr(WHY[a.why], { n: a.status || "" }) : "");

/* ------------------------------------------------------------- not posted */
// What a refusal says of one piece, read once, when it is first drawn: { kind: "price", line, price (in Inventory) } or
// { kind: "stock", line }; null for any other refusal. The sentence is the server's, as sent, or the till's own for a piece
// of an open case (outcome.js refusalText), kept in the language it was made in.
const CASE_PIECE = "Piece {s} is not in stock. It may have been sold by the unknown sale or by another sale. Check Tickets.";
const refusedPieces = new WeakMap();               // S.refusal → what it says of one piece
function refusedPiece(r) {
  if (refusedPieces.has(r)) return refusedPieces.get(r);
  const text = String(r.text || ""), of = (serial) => r.sale.lines.find((l) => l.serial === serial);
  const price = /^The price of piece (.+) is ([\d\s]+) so'm in Inventory\./.exec(text), stock = /^piece (.+) is not in stock$/.exec(text);
  const own = price || stock ? null : r.sale.lines.find((l) => [CASE_PIECE, RU[CASE_PIECE]].some((x) => x.replace("{s}", l.serial) === text));
  const line = price ? of(price[1]) : stock ? of(stock[1]) : own;
  const what = !line ? null : price ? { kind: "price", line, price: Number(price[2].replace(/\D/g, "")) } : { kind: "stock", line, own: !!own };
  refusedPieces.set(r, what);
  return what;
}
// The refusal of the sale on screen; null when there is none, or when the piece it is about has been taken off the sale
// (it may have been added again, with the price it has now): then it says nothing about this sale any more.
function currentRefusal() {
  const r = S.refusal;
  if (!r || r.sale !== S.sale) return null;
  const p = refusedPiece(r);
  return p && !S.sale.lines.includes(p.line) ? null : r;
}
// The piece that makes the server refuse this sale as it stands; the review then offers only the way back to the sale.
function refusalAbout() {
  const r = currentRefusal();
  return r ? refusedPiece(r) : null;
}
const wholeSums = (t) => t.replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0");       // a sum never breaks over two lines
function refusalBox() {
  const r = currentRefusal();
  if (!r) return null;
  const s = r.sale, p = refusedPiece(r), client = s.walk_in ? "—" : saleClientText(s);
  const text = p && p.own ? tr(CASE_PIECE, { s: p.line.serial }) : serverText(r.text);
  return errorPanel(tr("Not posted. No payment was recorded."), wholeSums([text, r.more ? tr(r.more) : ""].filter(Boolean).join(" ")),
    { id: "post-outcome", class: "refused", kids: [
      p && p.kind === "stock" ? el("p", { class: "oc-next", text: tr("Go back to the sale and remove this piece.") }) : null,
      el("p", { class: "oc-still", text: tr("Still on the sale: {what}.", { what: [client === "—" ? null : client, pl(s.lines.length, "piece")].filter(Boolean).join(", ") }) }),
      p || r.stored === false || r.checked ? null : el("p", { class: "small", text: tr("The sale can be changed and posted again.") })] });
}
// A panel not seen before is brought into view: on a phone Post stands far below it. The control that was pressed is gone,
// so the keyboard goes to the panel. Drawn again (a payment added, a check that ends), nothing moves; the frozen review is
// opened at its panel every time (always: back from Tickets, the page may stand anywhere).
let outcomeSeen = null;
function outcomeInView(always) {
  const box = $("#post-outcome"), key = S.attempt ? S.attempt.id + S.attempt.state : S.refusal;
  if (!box || S.locked || (outcomeSeen === key && !always)) return;
  outcomeSeen = key;
  box.tabIndex = -1;
  if (!kitLayerOpen() && (!document.activeElement || document.activeElement === document.body)) box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "nearest" });
}

/* ------------------------------------------------------- the frozen review */
// The owner: the frozen sale with the panel. Another account with Manage the till: the reconciliation view (read-only,
// the client only with the Clients right). Anyone else: one line, and no sale can start.
function renderFrozen(main) {
  const a = S.attempt, mine = ownsAttempt(a);
  if (!mine && !S.rights.manage && hasRef(a)) {      // the till settles it for whoever is signed in; nothing of the sale is shown
    main.append(screenBox("screen-review", true, outcomeBox(a)));
    outcomeInView(true);
    return;
  }
  if (!mine && !S.rights.manage) {
    main.append(screenBox("screen-review", true,
      el("div", { class: "frame", id: "unknown-notice", role: "status" },
        el("b", { text: tr("A sale by {name} has an unknown status.", { name: who(a.account) || "—" }) }), " ",
        tr("A new sale can start once someone with Manage the till has checked Tickets or handed it off."))));
    return;
  }
  main.append(screenBox("screen-review", true,
    outcomeBox(a),
    el("div", { class: "rv-layout" },
      reviewSale(a.sale, { id: "frozen-sale", class: "frozen", title: mine ? tr("Review the sale") : tr("A sale by {name}", { name: who(a.account) }), note: [
        el("p", { class: "rv-note small", text: mine ? tr("This sale was sent and cannot be changed until its outcome is known.")
          : tr("The sale as it was sent, read-only. It is not posted again from here.") }),
        a.mode === "training" ? el("p", { class: "tk-train-note", text: tr("Test sale: nothing real changes.") }) : null] }),
      // the client only with the Clients right as it is now, for the owner too (UX-03 F4: rights are read afresh at sign-in)
      reviewSide(a.sale, a.total, !!S.rights.crm))));
  outcomeInView(true);
}
// The panel across the top: "sending", then "status unknown" with what can be done, by whom.
function outcomeBox(a) {
  if (a.state === "sending") {
    return el("div", { class: "sending", id: "post-outcome", role: "status", "aria-live": "polite" },
      el("p", { class: "err-h", text: tr("Sending") }),
      el("p", { text: tr("Sending the sale… Do not post it again and do not close this page.") }));
  }
  const mine = ownsAttempt(a), live = a.mode === "live", sameMode = S.mode === a.mode;
  if (hasRef(a) && !(askStuck(a) && (mine || S.rights.manage))) return askBox(a);
  const kids = [
    hasRef(a) ? el("p", { class: "oc-note", id: "oc-asked", text: askNoText(a) }) : null,
    el("p", { class: "small oc-why", text: [whyText(a), tr("Sent by {name}, {when}.", { name: who(a.account) || "—", when: ocStamp(a.at) })].filter(Boolean).join(" ") }),
    draftLine(a),
    sameMode && live ? checkLine(a) : null];
  const acts = [];
  if (!sameMode) {
    kids.push(el("p", { class: "oc-note", id: "oc-mode", text: tr("The till is now in {now}; this sale was sent in {then}. It can be checked only in {then}.",
      { now: modeName(S.mode), then: modeName(a.mode) }) }));
    if (S.rights.manage) acts.push(ocBtn("oc-switch", tr("Switch back to {mode} to check", { mode: modeName(a.mode) }), () => switchMode(a.mode)));
  } else {
    const one = live && mine ? agreeing(a) : [];
    if (S.rights.view) acts.push(ocBtn("oc-check", tr("Check Tickets"), () => checkTickets(a), one.length === 1 ? "" : "primary big"));
    else kids.push(el("p", { class: "oc-note", id: "oc-noview", text: tr("Your account cannot look up sales. Ask a manager to check Tickets.") }));
    if (one.length === 1) acts.push(ocBtn("oc-match", tr("This is the sale: {no}", { no: one[0].no }), confirmMatch, "primary big"));
    if (!live && S.rights.manage) acts.push(ocBtn("oc-discard", tr("Discard this test sale"), discardTest));
  }
  if (S.rights.manage && (!sameMode || (live && checkFinished(a)))) acts.push(ocBtn("oc-handoff", tr("Hand off unresolved sale"), handOff));
  if (hasRef(a)) acts.push(askAgainBtn());
  if (acts.length) kids.push(el("div", { class: "oc-acts" }, acts));
  return errorPanel(tr("Sale status unknown."), tr("Do not post it again until Tickets has been checked."), { id: "post-outcome", class: "unknown", kids });
}
/* ------------------------------------ the till asks the server (attempt.js) */
const ASK_NO = {
  running: "The server is still working on this sale.",
  connection: "The till could not reach the server.",
  server: "The server could not say whether the sale was posted ({n}).",
  unreadable: "The server's answer could not be read.",
  mismatch: "The server found a ticket with another total or mode, so the till does not take it for this sale.",
  right: "Your account cannot check this sale. Someone who can make sales or manage the till has to sign in here.",
  keep: "The sale was not posted, but this tab could not keep it for {name}, so it stays here.",
};
const askNoText = (a) => (S.ask && ASK_NO[S.ask.no] ? tr(ASK_NO[S.ask.no], { n: S.ask.status || "", name: who(a.account) || "—" }) : "");
const askAgainBtn = () => ocBtn("oc-ask", tr("Check again"), () => askPosted(), askStuck(S.attempt) ? "" : "primary big");
// While the till asks: on card, no error, until a question has gone without an answer; then it says honestly that it does
// not know yet, why, and when it asks again. Nothing of the sale itself is in it: anyone signed in may see it.
function askBox(a) {
  const q = S.ask && S.ask.id === a.id ? S.ask : { state: "asking", no: null };
  const sent = [whyText(a), tr("Sent by {name}, {when}.", { name: who(a.account) || "—", when: ocStamp(a.at) })].filter(Boolean).join(" ");
  if (!q.no) {
    return el("div", { class: "sending asking", id: "post-outcome", role: "status", "aria-live": "polite" },
      el("p", { class: "err-h", text: tr("Checking whether the sale was posted…") }),
      el("p", { text: tr("The sale stays frozen until the answer comes. Do not enter it again and do not close this page.") }),
      el("p", { class: "small oc-why", text: sent }));
  }
  const line = q.state === "asking" ? "Checking whether the sale was posted…" : q.state === "waiting" ? "The till asks again by itself in a few seconds. Do not enter the sale again."
    : q.no === "right" || q.no === "keep" ? null : "The till asks again when the connection returns, or press Check again. Do not enter the sale again.";
  return errorPanel(tr(q.no === "keep" ? "Not posted. No payment was recorded." : "It is not known yet whether this sale was posted."), askNoText(a), { id: "post-outcome", class: "unknown asking", kids: [
    line ? el("p", { class: "oc-next", id: "oc-asks", text: tr(line) }) : null,
    askStuck(a) ? el("p", { class: "oc-next", id: "oc-manager", text: tr("Someone with Manage the till can look in Tickets or hand this sale off.") }) : null,
    el("p", { class: "small oc-why", text: sent }),
    q.state === "asking" || q.no === "right" ? null : el("div", { class: "oc-acts" }, askAgainBtn())] });
}
// The panel drawn again after a question or an answer; the keyboard stays in it when it was there.
function redrawAsk() {
  const box = $("#post-outcome"), held = !!box && box.contains(document.activeElement);
  redrawOutcome();
  if (!held) return;
  const to = $("#oc-ask") || $("#post-outcome");
  if (!to) return;
  if (to.id !== "oc-ask") to.tabIndex = -1;
  to.focus({ preventScroll: true });
}
// What became of a frozen sale that left the screen (attempt.js settled): one sentence each.
function settledText(n) {
  const v = { name: who(n.name) || "—", no: n.no || "", mode: n.mode ? modeName(n.mode) : "" };
  return n.say === "other" ? tr("The frozen sale was posted by the person who sent it: {name}.", v)
    : n.say === "posted" ? tr("The sale was posted: {no}.", v)
    : n.say === "back" ? tr("The sale was not posted. It is back under New sale.")
    : n.say === "nokeep" ? tr("This tab cannot keep the latest changes to this sale. Do not reload or close the page before the sale is posted or suspended.")
    : n.say === "noroom" ? tr("A sale that was not posted is kept in this tab, but it cannot be put back now: the browser has no room for it. Reload the page to try again.")
    : n.say === "void" ? tr("The sale was posted as {no} and has been voided since. It is not put back.", v)
    : n.say === "cleared" ? tr("The sale was posted as {no}, and that test ticket has been cleared since. It is not put back.", v)
    : n.mode && n.own ? tr("Checked: this sale was not posted. It is kept in this tab. When the till is in {mode} again, reload the page and it comes back.", v)
    : n.mode ? tr("Checked: the sale sent by {name} was not posted. It is kept in this tab and comes back when {name} signs in here while the till is in {mode}.", v)
    : tr("Checked: the sale sent by {name} was not posted. It is kept in this tab and comes back when {name} signs in here.", v);
}
function settledNotes() {
  if (!S.settled.length) return null;
  const box = el("div", { class: "notice oc-notice", id: "oc-settled", role: "status" }, S.settled.map((n) => el("p", {}, ...withNo(settledText(n), n.no))),
    ocBtn("oc-settled-ok", tr("Close"), () => { S.settled = []; box.remove(); }));
  return box;
}
function draftLine(subj) {
  if (!subj.draft_id) return null;
  const n = S.draftNote && S.draftNote.id === subj.id ? S.draftNote : null;
  return el("p", { class: "small oc-draft" + (n && n.failed ? " form-err" : ""), id: "oc-draft",
    text: n ? n.text : tr("Suspended sale #{n} is kept with this sale; it is not re-created or cancelled.", { n: subj.draft_id }) });
}
// What the till's own search found, for the panel, the Tickets band and the case band.
function checkLine(subj) {
  const c = S.check && S.check.id === subj.id ? S.check : null;
  if (!c) return null;
  const wrap = el("div", { class: "oc-check", id: "oc-check-" + (subj === S.attempt ? "attempt" : subj.id), "aria-live": "polite" });
  if (c.state === "running") { wrap.append(el("p", { class: "small", text: tr("Checking Tickets…") })); return wrap; }
  if (c.state === "failed") {
    wrap.append(el("p", { class: "form-err oc-failed", text: tr("The check could not finish: {e}", { e: c.err }) }),
      ocBtn("oc-retry", tr("Retry"), () => runCheck(subj)));
    return wrap;
  }
  const agree = c.results.filter((r) => r.agrees);
  wrap.append(el("p", { class: "small", text: tr("{n} read since {d}; {m} with the same total.", { n: pl(c.seen, "tkRead"), d: fmtDate(c.from + "T12:00:00+05:00"), m: c.results.length }) }));
  if (c.results.length) wrap.append(el("ul", { class: "oc-cands" }, c.results.map((r) => el("li", {},
    el("a", { class: "oc-no", href: "#/ticket/" + encodeURIComponent(r.ticket_id), text: r.no }), " ",
    el("span", { class: "tag " + (r.agrees ? "act" : "done"), text: tr(r.agrees ? "agrees" : r.unverified ? "Operator unverified" : "differs") })))));
  wrap.append(el("p", { class: "oc-verdict" + (agree.length === 1 && !c.note ? "" : " form-err"), id: "oc-verdict" },
    ...withNo(verdictText(c), agree.length === 1 ? agree[0].no : null)));
  if (c.note) wrap.append(el("p", { class: "form-err", id: "oc-note", text: c.note }));
  return wrap;
}
// The search's verdict in words (the box, the band, and the hand-off's confirm).
function verdictText(c) {
  const agree = c.results.filter((r) => r.agrees);
  return agree.length === 0 ? tr("No ticket agrees with this sale.") : agree.length === 1 ? tr("One ticket agrees with this sale: {no}.", { no: agree[0].no })
    : tr("{n} agree with this sale, so the till cannot tell which one it is.", { n: pl(agree.length, "tkRead") });
}
// A text with a ticket number in it, the number kept on one line (UX-03 screenshot c: "D-" and "000003" broke apart).
function withNo(text, no) {
  const i = no ? text.indexOf(no) : -1;
  if (i < 0) return [text];
  return [text.slice(0, i), el("span", { class: "oc-no", text: no }), text.slice(i + no.length)];
}
// The check's summary as a confirm line, every ticket number in it kept on one line (UX-03 screenshot c, in the confirm too).
function summaryLine(a) {
  const text = checkSummary(a);
  if (!text) return null;
  const c = S.check && S.check.id === a.id ? S.check : null;
  let parts = [text];
  for (const r of (c && c.results) || []) {
    if (!r.no) continue;
    parts = parts.flatMap((x) => (typeof x === "string" ? withNo(x, r.no) : [x]));
  }
  return el("p", { class: "kit-calm" }, ...parts);
}
// What the check of this attempt found, for the hand-off's confirm (UX-03 F6): the button is the same whatever it found.
function checkSummary(a) {
  if (S.mode !== a.mode) return tr("The till is now in {now}; this sale was sent in {then}. It can be checked only in {then}.", { now: modeName(S.mode), then: modeName(a.mode) });
  const c = S.check && S.check.id === a.id ? S.check : null;
  if (!c) return null;
  if (c.state === "running") return tr("Checking Tickets…");
  if (c.state === "failed") return tr("The check could not finish: {e}", { e: c.err });
  return [verdictText(c), c.note].filter(Boolean).join(" ");
}
// Redraw the parts that show an attempt or a case, wherever they are on screen.
function redrawOutcome() {
  const box = $("#post-outcome");
  if (box && S.attempt && box.closest("#screen-review")) { box.replaceWith(outcomeBox(S.attempt)); outcomeInView(); }
  const band = $("#check-band");
  if (band) band.replaceWith(checkBand());
  const cb = $("#case-band");
  if (cb) cb.replaceWith(caseBand());
}
/* ------------------------------------------------- a ticket beside the sale */
// "Compare with this sale" on a ticket: the frozen sale beside it, every difference marked. A frame of its own.
kitFold("oc-cmp", 560);                            // up to 560 px of room each point is a block, the two values under their headings (ui/fold.js)
function compareTable(subj, doc) {
  const rows = compareRows(subj, doc), diffs = rows.filter((r) => !r.same).length, unv = rows.find((r) => r.unverified);
  const cell = (label, text) => el("td", { "data-label": label, text });
  return frame(tr("Compare with this sale"), { class: "oc-compare", id: "oc-compare" },
    el("p", { class: diffs ? "form-err" : "ok-line", id: "oc-compare-verdict",
      text: diffs ? tr("Differs from the sale in {n}.", { n: pl(diffs, "difference") }) : tr("Agrees with the sale in every point.") }),
    unv ? el("p", { class: "small oc-op-note", id: "oc-op-note", text: tr("Entered by {name}: this page cannot confirm that this is {account}. Another cashier may have sold the same piece, so this ticket is not taken as this sale.",
      { name: unv.ticket, account: unv.sale }) }) : null,
    el("table", { class: "tbl oc-cmp", "aria-label": tr("Compare with this sale") },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }), el("th", { scope: "col", text: tr("This sale") }), el("th", { scope: "col", text: tr("This ticket") }), el("th", { scope: "col" }))),
      el("tbody", {}, rows.map((r) => el("tr", { class: r.same ? "" : "diff", "data-key": r.key },
        el("th", { scope: "row", text: r.label }), cell(tr("This sale"), r.sale), cell(tr("This ticket"), r.ticket),
        el("td", { class: "act" }, r.same ? null : el("span", { class: "tag alert", text: tr(r.unverified ? "Operator unverified" : "Differs") })))))));
}
// The band over the Tickets list while one is being checked: the pieces and the total, the search's result, Back.
function checkBand() {
  const subj = checkingSubject();
  if (!subj) return el("div", { id: "check-band", hidden: true });
  return el("div", { class: "band oc-band", id: "check-band", role: "status" },
    el("span", { class: "lbl", text: tr("Checking") }),
    el("span", { class: "oc-what", text: tr("{pieces} · total {x} so'm", { pieces: piecesText(subj.sale), x: fmtUZS(subj.total) }) }),
    subj.mode === "live" ? checkLine(subj) : null,
    el("div", { class: "oc-acts" }, ocBtn("oc-back", tr("Back to the sale"), () => backToSubject(subj))));
}

/* --------------------------------------------- a kept sale that was not read */
// The line on the till after a kept sale could not be read at boot, until it is closed.
function lostLine() {
  const notes = settledNotes();
  if (!S.lostAttempt) return notes;
  const lost = el("div", { class: "notice oc-notice", id: "oc-lost", role: "alert" },
    el("p", { text: tr("A sale kept in this tab could not be read. If a sale was being sent, check Tickets before entering it again.") }),
    ocBtn("oc-lost-ok", tr("Close"), () => { S.lostAttempt = false; const n = $("#oc-lost"); if (n) n.remove(); }));
  return notes ? el("div", {}, lost, notes) : lost;
}

/* ------------------------------------------------------------- open cases */
// On the till for anyone with Manage the till: "1 sale with unknown status", with Check Tickets again and Close the case.
function caseBand() {
  if (!S.rights.manage || !S.cases.length) return el("div", { id: "case-band", hidden: true });
  return el("section", { class: "band oc-band case-band", id: "case-band", role: "status" },
    el("span", { class: "lbl", text: pl(S.cases.length, "unknownSale") }),
    S.cases.map((c) => el("div", { class: "oc-case", "data-case": c.id },
      el("p", { class: "oc-what", text: tr("{pieces} · total {x} so'm", { pieces: piecesText(c.sale), x: fmtUZS(c.total) }) }),
      el("p", { class: "small", text: [tr("Sent by {name}, {when}.", { name: who(c.account) || "—", when: ocStamp(c.at) }),
        tr("Handed off by {name}, {when}.", { name: who(c.handed_by) || "—", when: ocStamp(c.handed_at) }), c.mode === "training" ? tr("Test sale.") : null].filter(Boolean).join(" ") }),
      c.draft_id ? el("p", { class: "small", text: S.draftNote && S.draftNote.id === c.id ? S.draftNote.text
        : tr("Suspended sale #{n} is kept with this sale; it is not re-created or cancelled.", { n: c.draft_id }) }) : null,
      c.mode === "live" && S.mode === "live" ? checkLine(c) : null,
      S.mode !== c.mode ? el("p", { class: "small", text: tr("Sent in {mode}: it can be checked only in that mode.", { mode: modeName(c.mode) }) }) : null,
      el("div", { class: "oc-acts" },
        S.rights.view && S.mode === c.mode ? ocBtn("case-check", tr("Check Tickets again"), () => checkTickets(c)) : null,
        c.draft_id && S.mode !== c.mode ? null : ocBtn("case-close", tr("Close the case"), () => closeCase(c))))));
}
