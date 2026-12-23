/* ===========================================================================
   The posting outcome (slice 6.0, U1-1 step A; Usability_U1_Plan_20Dec2026.md)
   The rule: the till never posts an uncertain sale a second time, and a search that finds nothing never turns that sale
   back into a postable one.
   - Post freezes the sale: a copy of what is sent (S.attempt: the sale, the payments, the client, the draft, the mode,
     the total, the signed-in account and the time) is kept in this tab (sessionStorage ATTEMPT_KEY), marked "sending",
     before the request goes. If the tab cannot keep it, the box says so and nothing is sent.
   - The answer gives one of three outcomes, in the box beside the total (#post-outcome), never in a toast. Posted: a
     ticket id, the same mode and the same total (the sale is cleared and the receipt opens). Refused: a refusal this
     request is known to get from the server (knownRefusal): the sale is editable again. Status unknown: anything else,
     also 30 seconds without an answer and a reload or a lock while sending. Unknown keeps the sale frozen.
   - Check Tickets opens the list in the same mode from the attempt's Tashkent day, and the till reads every page itself
     and every ticket with the same total (runCheck). "This is the sale" is offered only when exactly one ticket agrees in
     every point (compareRows); that ticket is read once more before the sale is cleared. Training never matches: a
     manager discards the test sale instead.
   - Hand off unresolved sale (Manage the till; once "Not found in Tickets", UX-03 F6) moves the frozen sale to a
     read-only open case (CASES_KEY) and frees the till. A case is never posted again; a manager closes it with a reason.
   Everything is kept in this tab only: a closed tab or another device cannot remind anyone (README).
   ========================================================================= */
Object.assign(RU, {
  "Sending": "Отправка",
  "Sending the sale… Do not post it again and do not close this page.": "Отправляем продажу… Не проводите её повторно и не закрывайте страницу.",
  "Sale status unknown.": "Статус продажи неизвестен.",
  "Do not post it again until Tickets has been checked.": "Не проводите продажу повторно, пока не проверите Чеки.",
  "Not posted": "Не проведено",
  "This attempt was not posted. The sale can be changed and posted again.": "Эта попытка не проведена. Продажу можно изменить и провести снова.",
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
    "Внёс(ла) {name}: страница не может подтвердить, что это {account}. Это изделие мог продать другой кассир, поэтому этот чек не принимается за эту продажу.",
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
  "A sale kept in this tab could not be read. If a sale was being sent, check Tickets before entering it again.":
    "Продажу, сохранённую в этой вкладке, не удалось прочитать. Если продажа отправлялась, проверьте Чеки, прежде чем вводить её снова.",
});
PL.unknownSale = { en: ["sale with unknown status", "sales with unknown status"],
  ru: ["продажа с неизвестным статусом", "продажи с неизвестным статусом", "продаж с неизвестным статусом"] };
PL.difference = { en: ["point", "points"], ru: ["пункт", "пункта", "пунктов"] };
PL.tkRead = { en: ["ticket", "tickets"], ru: ["чек", "чека", "чеков"] };

const ATTEMPT_KEY = "sales_post_attempt";   // sessionStorage, this tab only: the sale sent and not yet known
const CASES_KEY = "sales_open_cases";       // sessionStorage, this tab only: the handed-off sales with unknown status
// sessionStorage, this tab only: the sales refused with a 401 while the page locked, each for the account that sent it
// (UX-03 F2), as a list, oldest first: a second refusal never replaces the first (UX-03 F9)
const REFUSED_KEY = "sales_refused_sale";
const SEND_LIMIT_MS = 30000;                // no answer after this: status unknown
const TICKET_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// S.attempt: { id, state: "sending" | "unknown", why, status, at, account, label, mode, sale, lastPct, total, draft_id, sent }
//   label: the sending account's seller label, when this page knows it (the CRM session's my_rep), else null
// S.cases: open cases, each an attempt plus { handed_by, handed_at }
// S.refusal: { text, more, sale, stored }: the last attempt's refusal, shown while that sale is on screen
// S.check: the till's own search for one attempt or case: { id, state: "running" | "failed" | "done", err, seen, results, note }
// S.checking: the id of the attempt or case the Tickets screen is checking; S.draftNote: { id, text } (point 6)
S.attempt = null; S.cases = []; S.refusal = null; S.check = null; S.checking = null; S.draftNote = null;
let checkSeq = 0;
// The attempt whose post request is on its way from this page (pay.js postSale), or null. Only pageshow needs it: a page
// brought back from history with a request still running keeps "sending". Post itself is guarded by S.attempt.
let postingId = null;
// S.lostAttempt: a kept attempt or case was in the tab but could not be read at boot (dropped): one line says so.
S.lostAttempt = false;
// The page is being left (reload, another page): the browser cuts a request in flight, which is not a lost connection.
let pageLeaving = false;
window.addEventListener("pagehide", () => { pageLeaving = true; });

// Written and read back, or false (storage blocked or full).
function storeJSON(key, val) {
  try {
    if (val === null) { sessionStorage.removeItem(key); return sessionStorage.getItem(key) === null; }
    const t = JSON.stringify(val);
    sessionStorage.setItem(key, t);
    return sessionStorage.getItem(key) === t;
  } catch (e) { return false; }
}
function storedRaw(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
function readJSON(key) { try { return JSON.parse(sessionStorage.getItem(key) || "null"); } catch (e) { return null; } }
const validAttempt = (a) => !!(a && typeof a === "object" && typeof a.id === "string" && a.sale && Array.isArray(a.sale.lines) &&
  Array.isArray(a.sale.payments) && (a.mode === "live" || a.mode === "training") && typeof a.total === "number");
const modeName = (m) => tr(m === "live" ? "Live" : "Training");
const ocStamp = (iso) => fmtDate(iso) + " " + fmtTime(iso);
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase() && !blank(a);
const piecesText = (s) => s.lines.map((l) => [l.brand, pieceName(l), l.serial].filter(Boolean).join(" ")).join("; ");
// The Tashkent day of a moment, as the ticket filters take it (YYYY-MM-DD).
function tkDayOf(iso) {
  const t = tashkentDay(iso);
  return t ? t.y + "-" + String(t.m).padStart(2, "0") + "-" + String(t.d).padStart(2, "0") : tkToday(0);
}
// The signed-in account's seller label, which sales-api gives a ticket's "entered by" for a seller (actorLabel: the
// label is the person's CRM rep name, or the name). Only the CRM session tells this page (crm-api my_rep), and only for
// the same person; without it, null.
function ownSellerLabel() {
  const c = S.crm;
  return c && c.ref && !blank(c.ref.my_rep) && sameName(c.name, S.name) ? String(c.ref.my_rep).trim() : null;
}
function ocBtn(id, text, onclick, cls) { return el("button", { type: "button", class: "btn" + (cls ? " " + cls : ""), id, onclick }, text); }

/* ------------------------------------------------------------- the attempt */
// Point 1: the copy is kept and marked "sending" before anything is sent. null when the tab cannot keep it.
function freezeAttempt(sent) {
  const a = { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10), state: "sending", why: null, status: null,
    at: new Date().toISOString(), account: S.name || "", label: ownSellerLabel(), mode: S.mode, sale: JSON.parse(JSON.stringify(S.sale)), lastPct: S.lastPct,
    total: saleTotal(), draft_id: S.sale.draft_id || null, sent };
  S.refusal = null;
  if (!storeJSON(ATTEMPT_KEY, a)) {
    storeJSON(ATTEMPT_KEY, null);
    S.refusal = { text: tr("This tab could not keep a copy of the sale, so it was not sent. Nothing was posted."), sale: S.sale, stored: false };
    renderAll();
    return null;
  }
  S.attempt = a; S.check = null; S.checking = null; S.draftNote = null;
  S.sale = newSale(); S.lastPct = null;      // nothing on screen to edit, suspend or post: the frozen copy is the sale now
  sstore(KEPT_KEY, null);
  renderAll();
  return a;
}
// The attempt is over (posted, refused, matched, discarded or handed off).
function endAttempt() {
  storeJSON(ATTEMPT_KEY, null);
  S.attempt = null; S.check = null; S.checking = null; S.draftNote = null;
  checkSeq++;
}
// Posted: only a readable answer with a well-formed ticket id, the same mode and the same total.
function attemptAnswered(a, r) {
  const ok = !!r && typeof r === "object" && typeof r.ticket_id === "string" && TICKET_ID_RE.test(r.ticket_id) &&
    r.mode === a.mode && Number(r.total) === a.total;
  if (!ok) { attemptUnknown(a.id, r && typeof r === "object" && r.ticket_id ? "mismatch" : "unreadable"); return; }
  endAttempt();
  S.lastPosted = r;
  if (a.draft_id) loadDrafts();               // a resumed suspended sale is gone once posted
  go("#/receipt/" + encodeURIComponent(r.ticket_id));
  if (r.new_client_id) toast(tr("New client {id} saved in the CRM.", { id: r.new_client_id }));
}
// Refused: the sale comes back, editable; the box repeats the refusal. The duplicate client and the price path as before.
function attemptRefused(a, e) {
  // A 401: the page is locked. The sale is kept apart, bound to the account that sent it, never in the ordinary
  // kept-sale slot (which any account signing in next would take) and never on screen behind the lock (UX-03 F2). That
  // account gets it back after signing in, editable, if it may still make sales in the same mode (takeRefused).
  // Each refused sale is added to the tab's list (UX-03 F9): one for another account, or one already waiting, stays.
  if (S.locked) {
    const before = storedRaw(REFUSED_KEY);
    const list = readRefused().concat([{ account: a.account, mode: a.mode, sale: a.sale, lastPct: a.lastPct === undefined ? null : a.lastPct,
      text: refusalText(e), at: new Date().toISOString() }]);
    if (!storeJSON(REFUSED_KEY, list)) {      // the tab cannot keep it: the attempt stays (status unknown after sign-in)
      putBackRefused(before);                 // and the sales already kept stay as they were
      return;
    }
    endAttempt();
    S.sale = newSale(); S.lastPct = null; S.refusal = null;
    return;
  }
  endAttempt();
  S.sale = Object.assign(newSale(), a.sale);
  S.lastPct = a.lastPct === undefined ? null : a.lastPct;
  S.refusal = { text: refusalText(e), sale: S.sale };
  if (route().name === "review") renderAll(); else go("#/review");
  const refs = /^Already on file: /.test(e.raw || "") ? (e.raw.match(/\b(?:DLD|PRS)-\d{3,}\b/g) || []) : [];
  if (refs.length && S.sale.new_client) openOnFile(refs);
}
function attemptUnknown(id, why, status) {
  const a = S.attempt;
  if (!a || a.id !== id || a.state !== "sending") return;
  a.state = "unknown"; a.why = why; a.status = status || null;
  storeJSON(ATTEMPT_KEY, a);                  // kept in memory as well: the sale stays frozen on this page either way
  redrawOutcome();
}
function faultKind(e) {
  const n = e && e.status;
  if (!n) return "connection";
  if (n === 408) return "late";
  if (n >= 500) return "server";
  return "unexpected";
}
const WHY = {
  timeout: "No answer came within 30 seconds.",
  connection: "The connection was lost before an answer came.",
  late: "The server took too long to answer ({n}).",
  server: "The server answered with an error ({n}).",
  unexpected: "The till did not recognise the answer ({n}).",
  unreadable: "The answer could not be read.",
  mismatch: "The answer did not match this sale.",
  reloaded: "The page was reloaded or locked while the sale was being sent.",
};
const whyText = (a) => (WHY[a.why] ? tr(WHY[a.why], { n: a.status || "" }) : "");

/* Refusals the till recognises from the server for a post: sales-api's own checks (api/index.ts: requireSales, saleIn,
   expectMode, the client and discount rules) and pos_post_sale's and crm_client_add's raise exception texts, which
   come as 409. Anything else, of any status, is "status unknown". */
const POST_REFUSALS = [
  /^This account does not have access to Sales\.$/, /^Your account cannot (make sales|attach clients|add clients)\b/,
  /^Reload the page: it did not say which mode it shows\.$/, /^the till was switched to (training|live) — reload$/,
  /^Add at least one piece\.$/, /^A sale can (hold|take) at most \d+ (pieces|payments)\.$/, /^That is not a valid [a-z ]+( reference)?\.$/,
  /^[a-z_]+ must be (a number|an object|true or false|a list|one of .*|text)\.?$/i, /^payments must be a list\.$/,
  /^The discount reason (must be text|is too long)/, /^A discount above 10% needs a reason\./,
  /^Only the administrator can post a discount above 40%\./, /^The new client's .* (must be text|is too long)\.$/,
  /^Give the date of birth as YYYY-MM-DD\.$/, /^Write the client's name\.$/, /^That is not a phone number\.$/, /^That is not a date\.$/,
  /^That date of birth is outside the plausible range\.$/, /^Keep (the name|how you met|the note) under \d+ characters\.$/,
  /^Gender must be M or F\.$/, /^No sales rep with that name\.$/, /^Choose a current sales rep or the shared list\.$/, /^Already on file: /,
  /^no lines/, /^piece listed twice$/, /^piece .+ is twice in the sale$/, /^choose a client or walk-in/, /^choose a seller$/,
  /^seller .* is not a current sales rep$/, /^discount (must be|of .+ must be)/, /^price (must be positive|of .+ must be)/,
  /^Colibri receipt number is (too long|needed)$/, /^Colibri receipt .+ is already (on sale .+|in the register, loaded from Colibri)$/,
  /^suspended sale \d+ (no longer exists|belongs to the other mode|not found)$/, /^piece not found$/, /^piece .+ is not in stock$/,
  /^Piece .+ has no price in Inventory\./, /^The price of piece .+ in Inventory\./, /^piece .+ is in suspended sale \d+$/,
  /^piece .+ could not be marked sold$/, /^payment method must be/, /^unknown payment method/, /^card payments? needs? a card type$/,
  /^(payment amount must be|a payment must be) a /, /^payments -?\d+ do not match total -?\d+$/, /^a line total does not match/,
];
const SESSION_REFUSALS = /^(That session is not valid\.|Your session has expired\.|Enter your passcode)/;
function knownRefusal(e) {
  if (!e || typeof e.raw !== "string" || !e.raw) return false;
  if (e.status === 401) return SESSION_REFUSALS.test(e.raw);
  if (e.status !== 400 && e.status !== 403 && e.status !== 409) return false;
  return POST_REFUSALS.some((re) => re.test(e.raw));
}
// A piece of an open case that is not in stock: the box never says which sale took it (point 4).
function refusalText(e) {
  const m = /^piece (.+) is not in stock$/.exec(e.raw || "");
  if (m && S.cases.some((c) => c.sale.lines.some((l) => l.serial === m[1])))
    return tr("Piece {s} is not in stock. It may have been sold by the unknown sale or by another sale. Check Tickets.", { s: m[1] });
  return e.raw || e.message;                  // as sent; refusalBox puts it in the language on screen (app.js serverText)
}
function refusalBox() {
  const r = S.refusal;
  if (!r || r.sale !== S.sale) return null;
  return el("div", { class: "outcome refused", id: "post-outcome", role: "alert" },
    el("span", { class: "lbl", text: tr("Not posted") }),
    el("p", { class: "oc-main", text: [serverText(r.text), r.more ? tr(r.more) : ""].filter(Boolean).join(" ") }),
    r.stored === false ? null : el("p", { class: "small", text: tr("This attempt was not posted. The sale can be changed and posted again.") }));
}

/* ------------------------------------------------------- boot, history, ownership */
const validRefused = (k) => !!(k && typeof k === "object" && typeof k.account === "string" && k.account.trim() !== "" && k.sale && typeof k.sale === "object" &&
  Array.isArray(k.sale.lines) && Array.isArray(k.sale.payments) && (k.mode === "live" || k.mode === "training"));
// The tab's refused sales, readable ones only, oldest first. An earlier till kept one sale as a single entry: read as a list.
function readRefused() {
  const v = readJSON(REFUSED_KEY);
  return (Array.isArray(v) ? v : v ? [v] : []).filter(validRefused);
}
// The list as it was before a write that failed (best effort: storage may be blocked).
function putBackRefused(raw) {
  try { if (raw === null) sessionStorage.removeItem(REFUSED_KEY); else sessionStorage.setItem(REFUSED_KEY, raw); } catch (e) { /* as it is */ }
}
// The sales a 401 refused while the page locked (attemptRefused): one back on screen, editable, with the refusal, only for
// the verified account that sent it, with the post right as read at this sign-in, in the same mode. Anyone else's stay in
// the tab for them, unseen. Only the entry restored leaves the list; if the tab cannot write the list without it, nothing
// is taken and every entry stays. The same account refused twice in one mode: the older comes back first and the box
// says another is waiting; that one comes back at a later sign-in, never over a sale kept on screen at the lock (it
// waits, and boot's toast says so). An entry that cannot be read is dropped alone. Returns the number of pieces put back.
// The sale kept for the sign-in trip will come back (the same test as app.js takeKeptSale): readable, with lines, same mode.
function keptComesBack() {
  let k = null;
  try { k = JSON.parse(sstore(KEPT_KEY) || "null"); } catch (e) { k = null; }
  return !!(k && k.sale && Array.isArray(k.sale.lines) && k.mode === S.mode);
}
function takeRefused() {
  const raw = storedRaw(REFUSED_KEY);
  if (raw === null) return 0;
  const list = readRefused();
  const all = readJSON(REFUSED_KEY);
  if (!Array.isArray(all) || all.length !== list.length) {   // unreadable entries, or the earlier single form: tidied
    if (!storeJSON(REFUSED_KEY, list.length ? list : null)) putBackRefused(raw);
  }
  const mine = (k) => sameName(k.account, S.name) && k.mode === S.mode;
  const i = S.rights.post ? list.findIndex(mine) : -1;
  if (i < 0) return 0;
  const k = list[i];
  if (k.waiting && keptComesBack()) {   // the sale kept on screen at the lock comes back; this one waits
    S.refusedWaiting = true;             // boot says so in the same toast as the kept sale (app.js)
    return 0;
  }
  const rest = list.filter((x, j) => j !== i);
  const more = rest.some(mine);
  const left = rest.map((x) => (mine(x) ? Object.assign({}, x, { waiting: true }) : x));
  const before = storedRaw(REFUSED_KEY);
  if (!storeJSON(REFUSED_KEY, left.length ? left : null)) {   // not let go by the tab: it would come back a second time
    putBackRefused(before);
    return 0;
  }
  const s = Object.assign(newSale(), k.sale);
  // the client fields as this account may hold them now (the Clients right may have been taken away), as draftToSale
  if (!S.rights.crm) s.client_name = null;
  if (s.new_client && !mayHoldNew()) {
    s.held_new = { name: S.rights.crm ? s.new_client.name || null : null };
    s.new_client = null;
  }
  sstore(KEPT_KEY, null);                        // a sale kept for the sign-in trip (maybe another account's) never comes back over it
  S.sale = s;
  S.lastPct = k.lastPct === undefined ? null : k.lastPct;
  const text = k.text ? String(k.text) : "";
  const next = more ? "Another sale refused when the session ended is kept in this tab for this account. It comes back at the next sign-in." : "";
  if (text || next) S.refusal = { text, more: next, sale: S.sale };
  return S.sale.lines.length;
}
// After a sign-in or a reload: the attempt and the cases come back from the tab. One still "sending" lost its answer
// with the page: status unknown. The kept sale is not used while an attempt is open (the attempt is the sale).
// An attempt or a case that is in the tab but cannot be read is dropped, and one line on the till says so (lostLine).
// takeKept: app.js takeKeptSale. A sale refused with a 401 (takeRefused) comes first, for its own account only.
function outcomeBoot(takeKept) {
  const cases = readJSON(CASES_KEY);
  S.cases = Array.isArray(cases) ? cases.filter(validAttempt) : [];
  if (storedRaw(CASES_KEY) !== null && (!Array.isArray(cases) || S.cases.length !== cases.length)) {
    S.lostAttempt = true;
    storeJSON(CASES_KEY, S.cases.length ? S.cases : null);
  }
  const a = readJSON(ATTEMPT_KEY);
  if (!validAttempt(a)) {
    if (storedRaw(ATTEMPT_KEY) !== null) { S.lostAttempt = true; storeJSON(ATTEMPT_KEY, null); }
    return takeRefused() || takeKept();
  }
  if (a.state !== "unknown") { a.state = "unknown"; a.why = "reloaded"; storeJSON(ATTEMPT_KEY, a); }
  S.attempt = a;
  sstore(KEPT_KEY, null);
  S.sale = newSale(); S.lastPct = null;
  return 0;
}
// A page brought back from the browser's history keeps its memory: the tab's copy follows it, and one that was sending
// has lost its answer.
window.addEventListener("pageshow", (e) => {
  ocLeaving = false;
  if (!e.persisted) return;
  pageLeaving = false;
  const a = S.attempt || readJSON(ATTEMPT_KEY);
  if (validAttempt(a)) {
    if (a.state === "sending" && postingId !== a.id) { a.state = "unknown"; a.why = "reloaded"; }
    S.attempt = a; S.sale = newSale();
    storeJSON(ATTEMPT_KEY, a);
  }
  const stored = readJSON(CASES_KEY);
  if (Array.isArray(stored)) for (const c of stored.filter(validAttempt)) if (!S.cases.some((x) => x.id === c.id)) S.cases.push(c);
  if (!S.locked) renderAll();
});
// Closing or reloading the tab while a sale is sending or its status is unknown: the browser asks first (the attempt is
// kept in this tab only). Not through kitUnsaved: its Back guard would ask "Leave without saving?" on the frozen review,
// where Back changes nothing. A lock the sign-in code starts (kitHubLeaving) never asks, and neither does a way out the
// person has just answered Leave on in the till's own question (app.js beforeLeave: ocLeaveConfirmed), so it is asked
// once. That answer holds for a few seconds only, or until the page is shown again: a later reload still asks.
let ocLeaving = false, ocLeavingTimer = 0;
function ocLeaveConfirmed() {
  ocLeaving = true;
  clearTimeout(ocLeavingTimer);
  ocLeavingTimer = setTimeout(() => { ocLeaving = false; }, 3000);
}
window.addEventListener("beforeunload", (e) => {
  if (!S.attempt || S.locked || ocLeaving || (typeof kitHubLeaving !== "undefined" && kitHubLeaving)) return;
  e.preventDefault();
  e.returnValue = "";
});
const ownsAttempt = (a) => !!a && sameName(a.account, S.name);
// A suspended sale behind an open attempt or case: not resumed or cancelled here (point 6).
const draftHeld = (id) => !!id && ((S.attempt && S.attempt.draft_id === id) || S.cases.some((c) => c.draft_id === id));

/* ------------------------------------------------------- the frozen review */
// The owner: the frozen sale with the box. Another account with Manage the till: the reconciliation view (read-only,
// the client only with the Clients right). Anyone else: one line, and no sale can start.
function renderFrozen(main) {
  const a = S.attempt, mine = ownsAttempt(a);
  if (!mine && !S.rights.manage) {
    main.append(el("section", { class: "sheet", id: "screen-review" },
      el("div", { class: "notice oc-notice", id: "unknown-notice", role: "status" },
        el("b", { text: tr("A sale by {name} has an unknown status.", { name: who(a.account) || "—" }) }), " ",
        tr("A new sale can start once someone with Manage the till has checked Tickets or handed it off."))));
    return;
  }
  main.append(el("section", { class: "sheet", id: "screen-review" },
    el("div", { class: "sheet-head" }, el("h1", { text: mine ? tr("Review the sale") : tr("A sale by {name}", { name: who(a.account) }) })),
    el("p", { class: "rv-note small", text: mine ? tr("This sale was sent and cannot be changed until its outcome is known.")
      : tr("The sale as it was sent, read-only. It is not posted again from here.") }),
    a.mode === "training" ? el("p", { class: "tk-train-note", text: tr("Test sale: nothing real changes.") }) : null,
    el("div", { class: "rv-layout" },
      // the client only with the Clients right as it is now, for the owner too (UX-03 F4: rights are read afresh at sign-in)
      el("div", { class: "rv-main frozen", id: "frozen-sale" }, reviewMain(a.sale, !!S.rights.crm)),
      el("aside", { class: "pay-side rv-side", "aria-label": tr("Summary") },
        el("span", { class: "lbl", text: tr("Total") }),
        el("div", { class: "keynum", id: "review-total" }, fmtUZS(a.total), el("small", { text: tr("so'm") })),
        el("div", { class: "ps-block" }, el("span", { class: "lbl", text: tr("Payments") }), reviewPays(a.sale)),
        outcomeBox(a)))));
}
// The box beside the total: "sending", then "status unknown" with what can be done, by whom.
function outcomeBox(a) {
  if (a.state === "sending") {
    return el("div", { class: "outcome sending", id: "post-outcome", role: "status", "aria-live": "polite" },
      el("span", { class: "lbl", text: tr("Sending") }),
      el("p", { class: "oc-main", text: tr("Sending the sale… Do not post it again and do not close this page.") }));
  }
  const mine = ownsAttempt(a), live = a.mode === "live", sameMode = S.mode === a.mode;
  const box = el("div", { class: "outcome unknown", id: "post-outcome", role: "alert" },
    el("p", { class: "oc-main" }, el("b", { text: tr("Sale status unknown.") }), " ", tr("Do not post it again until Tickets has been checked.")),
    el("p", { class: "small oc-why", text: [whyText(a), tr("Sent by {name}, {when}.", { name: who(a.account) || "—", when: ocStamp(a.at) })].filter(Boolean).join(" ") }),
    draftLine(a),
    sameMode && live ? checkLine(a) : null);
  const acts = [];
  if (!sameMode) {
    box.append(el("p", { class: "oc-note", id: "oc-mode", text: tr("The till is now in {now}; this sale was sent in {then}. It can be checked only in {then}.",
      { now: modeName(S.mode), then: modeName(a.mode) }) }));
    if (S.rights.manage) acts.push(ocBtn("oc-switch", tr("Switch back to {mode} to check", { mode: modeName(a.mode) }), () => switchMode(a.mode)));
  } else {
    const one = live && mine ? agreeing(a) : [];
    if (S.rights.view) acts.push(ocBtn("oc-check", tr("Check Tickets"), () => checkTickets(a), one.length === 1 ? "" : "primary"));
    else box.append(el("p", { class: "oc-note", id: "oc-noview", text: tr("Your account cannot look up sales. Ask a manager to check Tickets.") }));
    if (one.length === 1) acts.push(ocBtn("oc-match", tr("This is the sale: {no}", { no: one[0].no }), confirmMatch, "primary"));
    if (!live && S.rights.manage) acts.push(ocBtn("oc-discard", tr("Discard this test sale"), discardTest));
  }
  if (S.rights.manage && (!sameMode || (live && checkFinished(a)))) acts.push(ocBtn("oc-handoff", tr("Hand off unresolved sale"), handOff));
  if (acts.length) box.append(el("div", { class: "oc-acts" }, acts));
  return box;
}
function draftLine(subj) {
  if (!subj.draft_id) return null;
  const n = S.draftNote && S.draftNote.id === subj.id ? S.draftNote : null;
  return el("p", { class: "small oc-draft" + (n && n.failed ? " form-err" : ""), id: "oc-draft",
    text: n ? n.text : tr("Suspended sale #{n} is kept with this sale; it is not re-created or cancelled.", { n: subj.draft_id }) });
}
// What the till's own search found, for the box, the Tickets band and the case band.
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
// The till's own search of this attempt has finished, with a result or with a failure (and Retry): only then, in Live and
// the same mode, is "Hand off unresolved sale" offered.
const checkFinished = (a) => !!S.check && S.check.id === a.id && (S.check.state === "done" || S.check.state === "failed");
const agreeing = (a) => (a.mode === "live" && S.check && S.check.id === a.id && S.check.state === "done") ? S.check.results.filter((r) => r.agrees) : [];
// Redraw the parts that show an attempt or a case, wherever they are on screen.
function redrawOutcome() {
  const box = $("#post-outcome");
  if (box && S.attempt && box.closest("#screen-review")) box.replaceWith(outcomeBox(S.attempt));
  const band = $("#check-band");
  if (band) band.replaceWith(checkBand());
  const cb = $("#case-band");
  if (cb) cb.replaceWith(caseBand());
}

/* ---------------------------------------------------------- the search (point 3) */
function checkingSubject() {
  if (!S.checking) return null;
  if (S.attempt && S.attempt.id === S.checking) return S.attempt;
  return S.cases.find((c) => c.id === S.checking) || null;
}
// The list in the same mode, filters fresh: from the attempt's own Tashkent day through tomorrow (an iPad clock a little
// slow near midnight still covers today's tickets), posted, from the till.
function checkTickets(subj) {
  S.checking = subj.id;
  S.tk = { f: { q: "", from: tkDayOf(subj.at), to: tkToday(-1), seller: "", source: subj.mode === "training" ? "training" : "delardi", status: "posted" },
    page: 1, data: null, err: null, seq: 0 };
  if (subj.mode === "live" && S.mode === "live") runCheck(subj);
  else if (subj.draft_id) readDraft(subj);
  go("#/tickets");
}
// The till's own search: every page of that list, and the details of every ticket with the same total.
async function runCheck(subj) {
  const seq = ++checkSeq;
  S.check = { id: subj.id, state: "running" };
  redrawOutcome();
  const f = { from: tkDayOf(subj.at), to: tkToday(-1), status: "posted", source: "delardi" };
  try {
    if (subj.draft_id) await readDraft(subj);
    if (seq !== checkSeq) return;
    const rows = new Map();
    let count = 0;
    for (let page = 1, pages = 1; page <= pages; page++) {
      const r = await api("tickets", { filters: Object.assign({ page }, f) });
      if (seq !== checkSeq) return;
      if (!r || !Array.isArray(r.rows) || typeof r.count !== "number") throw new Error(tr("The list of tickets could not be read."));
      r.rows.forEach((x) => rows.set(x.ticket_id, x));
      count = r.count;
      pages = Math.min(Math.ceil(r.count / (r.page_size || 50)), 100000);
    }
    if (rows.size !== count) throw new Error(tr("The list of tickets changed while it was read."));
    const same = [...rows.values()].filter((x) => x.status === "posted" && Number(x.net) === subj.total);
    const results = [];
    for (const x of same) {
      const d = await api("ticket", { ticket_id: x.ticket_id });
      if (seq !== checkSeq) return;
      if (!d || !d.ticket || !Array.isArray(d.lines)) throw new Error(tr("Ticket {no} could not be read.", { no: shownNo(x) }));
      results.push(Object.assign(candidateOf(subj, d, shownNo(d.ticket)), { ticket_id: x.ticket_id }));
    }
    S.check = { id: subj.id, state: "done", seen: rows.size, results, from: f.from, note: null };
  } catch (e) {
    if (seq !== checkSeq) return;
    S.check = { id: subj.id, state: "failed", err: e.message };
  }
  redrawOutcome();
}
// Every point the frozen sale and a ticket must agree on, side by side. The client is compared by reference (what every
// person who can see tickets sees); a new client's name only with the Clients right.
function compareRows(subj, doc) {
  const s = subj.sale, t = doc.ticket || {}, lines = (doc.lines || []).filter((l) => l.kind !== "refund"), pays = doc.payments || [];
  const rows = [];
  // unverified: not the same, and this page cannot tell either way (the operator without a known seller label): it
  // counts as a difference all the same
  const row = (key, label, a, b, same, unverified) => rows.push({ key, label, sale: a, ticket: b, same: !!same, unverified: !same && !!unverified });
  const src = subj.mode === "live" ? "delardi" : "training";
  row("source", tr("Source"), tr(SOURCE_LABEL[src]), tr(SOURCE_LABEL[t.source] || t.source || "—"), t.source === src);
  row("status", tr("Status"), tr("Posted"), tr(t.status === "void" ? "Void" : t.status === "posted" ? "Posted" : String(t.status || "—")), t.status === "posted");
  const ids = (xs) => xs.map((x) => x.piece_id).sort().join();
  row("pieces", tr("Pieces"), s.lines.map((l) => l.serial).sort().join(", "), lines.map((l) => l.serial_raw || "—").sort().join(", "),
    lines.length === s.lines.length && ids(lines) === ids(s.lines));
  const pct = (v) => Math.round((Number(v) || 0) * 10000);
  // no discount, no discount text (UX-03 screenshot b: "−0%")
  const lineText = (net, d, seller) => [fmtUZS(net), pct(d) ? "−" + pctText(d) + "%" : null, seller || "—"].filter(Boolean).join(" · ");
  for (const l of s.lines) {
    const m = lines.find((x) => x.piece_id === l.piece_id);
    const want = l.seller || s.seller, got = m ? m.seller || t.seller : null;
    row("line", l.serial, lineText(lineNet(l), l.discount_pct, want), m ? lineText(m.net, m.discount_pct, got) : "—",
      !!m && Number(m.net) === lineNet(l) && pct(m.discount_pct) === pct(l.discount_pct) && (got || "") === (want || ""));
  }
  row("seller", tr("Seller"), s.seller || "—", t.seller || "—", (t.seller || "") === (s.seller || ""));
  const total = docTotal(doc.lines);
  row("total", tr("Total"), fmtUZS(subj.total), fmtUZS(total), total === subj.total);
  // both sides normalised first: the database keeps a Visa card as method "visa" (UX-03 F3, payNorm)
  const pk = (p) => { const n = payNorm(p); return n.method + "|" + (n.card_type || "") + "|" + n.amount; };
  const pt = (xs) => xs.map((p) => payLabel(p) + " " + fmtUZS(p.amount)).join(", ") || "—";
  row("payments", tr("Payments"), pt(s.payments), pt(pays), s.payments.map(pk).sort().join() === pays.map(pk).sort().join());
  // The operator: the API names it by the seller label where the account is a seller's (sales-api actorLabel). It agrees
  // only with the verified sign-in name or with the label kept at Post (UX-03 F1). With no label known (no CRM session)
  // another name is "Operator unverified": a different cashier could have sold the same piece, so the ticket is never
  // taken as this sale (README, step B).
  const label = subj.label || null;
  const opSame = sameName(t.entered_by, subj.account) || (!!label && sameName(t.entered_by, label));
  row("operator", tr("Entered by"), who(subj.account) + (label && !sameName(label, subj.account) ? " · " + label : "") || "—",
    t.entered_by ? who(t.entered_by) : "—", opSame, !label && !blank(t.entered_by));
  // UX-03 F4: the Clients right as it is now decides every client field shown, the reference included, for the owner and
  // a manager alike. Without it the reference is still compared, but never printed.
  const crm = !!S.rights.crm, name = doc.client_name || null, hid = tr("Client not shown (no Clients right)");
  let want, same;
  if (s.walk_in) { want = walkInText(); same = !!t.walk_in && blank(t.client_id); }
  else if (s.client_id) { want = crm ? s.client_id + (s.client_name ? " · " + s.client_name : "") : hid; same = !t.walk_in && t.client_id === s.client_id; }
  else if (s.new_client) {
    want = crm ? tr("New client") + ": " + s.new_client.name : hid;
    // with the Clients right the name must be there and the same; without it only the reference can be compared
    same = !t.walk_in && !blank(t.client_id) && (!crm || (!!name && sameName(name, s.new_client.name)));
  } else { want = "—"; same = false; }
  const got = t.walk_in ? walkInText() : t.client_id ? (crm ? t.client_id + (name ? " · " + name : "") : hid) : "—";
  row("client", tr("Client"), want, got, same);
  return rows;
}
// A ticket agrees only when every row does: an unverified operator is not agreement (UX-03 F1).
const allAgree = (rows) => rows.every((r) => r.same);
// The search's result for one ticket: agrees, or not, and whether the only point against it is an unverified operator.
function candidateOf(subj, d, no) {
  const rows = compareRows(subj, d), off = rows.filter((r) => !r.same);
  return { ticket_id: d.ticket.ticket_id, no, agrees: !off.length, unverified: off.length > 0 && off.every((r) => r.unverified) };
}
// "Compare with this sale" on a ticket: the frozen sale beside it, every difference marked.
function compareTable(subj, doc) {
  const rows = compareRows(subj, doc), diffs = rows.filter((r) => !r.same).length, unv = rows.find((r) => r.unverified);
  return el("div", { class: "oc-compare", id: "oc-compare" },
    el("p", { class: diffs ? "form-err" : "ok-line", id: "oc-compare-verdict",
      text: diffs ? tr("Differs from the sale in {n}.", { n: pl(diffs, "difference") }) : tr("Agrees with the sale in every point.") }),
    unv ? el("p", { class: "small oc-op-note", id: "oc-op-note", text: tr("Entered by {name}: this page cannot confirm that this is {account}. Another cashier may have sold the same piece, so this ticket is not taken as this sale.",
      { name: unv.ticket, account: unv.sale }) }) : null,
    el("div", { class: "tk-scroll" }, el("table", { class: "tbl oc-cmp", "aria-label": tr("Compare with this sale") },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }), el("th", { scope: "col", text: tr("This sale") }), el("th", { scope: "col", text: tr("This ticket") }), el("th", { scope: "col" }))),
      el("tbody", {}, rows.map((r) => el("tr", { class: r.same ? "" : "diff", "data-key": r.key },
        el("th", { scope: "row", text: r.label }), el("td", { text: r.sale }), el("td", { text: r.ticket }),
        el("td", {}, r.same ? null : el("span", { class: "tag alert", text: tr(r.unverified ? "Operator unverified" : "Differs") }))))))));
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
// Back to the frozen review (an attempt) or to the till with its case band (a case).
function backToSubject(subj) { go(subj === S.attempt ? "#/review" : "#/sale"); }

/* ----------------------------------------------------------- dispositions */
function setDraftNote(subj, text, failed) { S.draftNote = { id: subj.id, text, failed: !!failed }; redrawOutcome(); }
// Point 6: the suspended sale behind it, read afresh. It proves nothing either way; false when it could not be read.
// A sale sent in the other mode: its suspended sale is listed only in that mode. The hand-off still goes ahead (it keeps
// everything); closing the case waits for that mode (caseBand).
async function readDraft(subj) {
  const id = subj.draft_id;
  if (!id) return true;
  if (S.mode !== subj.mode) {
    setDraftNote(subj, tr("Suspended sale #{n} belongs to {mode}: it can be read only in that mode.", { n: id, mode: modeName(subj.mode) }), false);
    return true;
  }
  // Without the post right (a manager who does not sell) suspended sales cannot be read: said in the box, and the
  // disposition goes ahead (the draft is kept with the case either way).
  const noRight = () => { setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: tr("This account cannot read suspended sales.") }), true); return true; };
  if (!S.rights.post) return noRight();
  let r;
  try { r = await api("drafts"); } catch (e) {
    if (e.status === 403) return noRight();
    if (e.status !== 401) setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: e.message }), true);
    return false;
  }
  if (!r || !Array.isArray(r.drafts) || r.mode !== subj.mode) {
    setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: tr("The answer could not be read.") }), true);
    return false;
  }
  S.drafts = r.drafts; refreshSuspended();
  const d = r.drafts.find((x) => x.draft_id === id);
  if (!d) { setDraftNote(subj, tr("Suspended sale #{n} is no longer on file. That does not prove this sale was posted.", { n: id }), false); return true; }
  setDraftNote(subj, draftNoteText(id, draftDiffs(d, subj.sale)), false);
  return true;
}
// The box's sentence for a suspended sale still on file: what differs, what agrees, and what could not be compared
// (review P3-3: a field that could not be compared is never said to agree).
const DRAFT_FIELDS = ["pieces", "prices", "discount", "sellers", "client"];
const DRAFT_IN = { en: { pieces: "pieces", prices: "prices", discount: "discounts", sellers: "sellers", client: "client", and: " and " },
  ru: { pieces: "изделиям", prices: "ценам", discount: "скидкам", sellers: "продавцам", client: "клиенту", and: " и " } };
function draftNoteText(id, r) {
  const the = (ks) => ks.map((k) => tr("the " + k)).join(", ");
  const notCompared = r.unchecked.length ? " " + tr("Could not be compared: {what}.", { what: the(r.unchecked) }) : "";
  if (r.off.length)
    return tr("Suspended sale #{n} is on file but differs from this sale. That does not prove anything about this sale.", { n: id }) + " " +
      tr("Differs in: {what}.", { what: the(r.off) }) + notCompared;
  if (!r.unchecked.length) return tr("Suspended sale #{n} is still on file and agrees with this sale in pieces, prices, discounts, sellers and client.", { n: id });
  const W = DRAFT_IN[LANG === "ru" ? "ru" : "en"], agreed = DRAFT_FIELDS.filter((k) => !r.unchecked.includes(k)).map((k) => W[k]);
  const list = agreed.length > 1 ? agreed.slice(0, -1).join(", ") + W.and + agreed[agreed.length - 1] : agreed.join("");
  return (agreed.length ? tr("Suspended sale #{n} is still on file and agrees with this sale in {what}.", { n: id, what: list })
    : tr("Suspended sale #{n} is still on file.", { n: id })) + notCompared;
}
// UX-03 F5: every field the suspended sale holds (pos_drafts_view: pieces, each line's price, net, discount and seller,
// the sale's seller, the client), normalised, against the sale as it was sent. Returns the names of what differs. A
// suspended sale holds no payments, so they are not compared, and the text says only what was. Returns { off, unchecked }:
// what differs, and what could not be compared (a piece with no price in Inventory now; a new client's name where the
// Clients right does not show it or a name is missing), never counted as agreeing (review P3-3).
function draftDiffs(d, s) {
  const out = [], add = (k) => { if (!out.includes(k)) out.push(k); };
  const unchecked = [], skip = (k) => { if (!unchecked.includes(k)) unchecked.push(k); };
  const str = (v) => String(v === null || v === undefined ? "" : v).trim();
  const pct = (v) => Math.round((Number(v) || 0) * 10000);
  const dl = d.lines || [], ids = (xs) => xs.map((x) => x.piece_id).sort().join();
  if (dl.length !== s.lines.length || ids(dl) !== ids(s.lines)) add("pieces");
  for (const l of s.lines) {
    const m = dl.find((x) => x.piece_id === l.piece_id);
    if (!m) continue;
    const otherPct = pct(m.discount_pct) !== pct(l.discount_pct);
    if (otherPct) add("discount");
    // the price, and the net where it does not follow from the discount (a "Set total" amount)
    const noPrice = m.price_uzs === null || m.price_uzs === undefined;
    if ((!noPrice && Number(m.price_uzs) !== Number(l.price_uzs)) ||
      (!otherPct && lineNet(m) !== null && lineNet(m) !== lineNet(l))) add("prices");
    else if (noPrice) skip("prices");
    if (str(m.seller) !== str(l.seller)) add("sellers");
  }
  if (str(d.seller) !== str(s.seller)) add("sellers");
  const kind = (x, held) => (x.walk_in ? "walk-in" : !blank(x.client_id) ? "id:" + str(x.client_id) : held ? "new" : "none");
  if (kind(d, d.has_new_client || !!d.new_client) !== kind(s, !!(s.new_client || s.held_new))) add("client");
  else if (kind(s, !!(s.new_client || s.held_new)) === "new") {
    // both hold a new client: the same person only by name, with the Clients right and both names known
    const dn = d.new_client && d.new_client.name, sn = (s.new_client && s.new_client.name) || (s.held_new && s.held_new.name);
    if (!S.rights.crm || blank(dn) || blank(sn)) skip("client");
    else if (!sameName(dn, sn)) add("client");
  }
  return { off: out, unchecked: unchecked.filter((k) => !out.includes(k)) };
}
const changesOf = (subj) => [{ label: tr("Pieces"), becomes: piecesText(subj.sale) }, { label: tr("Total"), becomes: fmtUZS(subj.total) + " " + tr("so'm") }];
// "This is the sale": exactly one ticket agrees. After Yes the ticket is read once more: still posted, not void, from the
// till, in the same mode, agreeing. Only then is the sale cleared and that receipt shown.
async function confirmMatch() {
  const a = S.attempt;
  if (!a || a.mode !== "live" || S.mode !== "live" || !ownsAttempt(a)) return;
  const one = agreeing(a);
  if (one.length !== 1) return;
  const c = one[0];
  const yes = await kitConfirm({ title: tr("Is {no} this sale?", { no: c.no }),
    body: [tr("The ticket agrees with this sale in every point. The till reads it once more, then clears this sale and shows that receipt."), tr("Nothing is posted again.")],
    changes: [{ label: tr("Ticket"), becomes: c.no }].concat(changesOf(a)), ok: tr("Yes, this is the sale"), lang: LANG });
  if (!yes || S.attempt !== a) return;
  if (!(await readDraft(a)) || S.attempt !== a) return;
  const stillOff = (why) => {
    if (S.attempt !== a || !S.check || S.check.id !== a.id) return;
    S.check.results = S.check.results.map((r) => (r.ticket_id === c.ticket_id ? Object.assign({}, r, { agrees: false }) : r));
    S.check.note = why;
    redrawOutcome();
  };
  let d;
  try { d = await api("ticket", { ticket_id: c.ticket_id }); }
  catch (e) { if (e.status !== 401) stillOff(tr("Ticket {no} could not be read again: {e}", { no: c.no, e: e.message })); return; }
  if (S.attempt !== a) return;
  const t = d && d.ticket;
  const why = !t || !Array.isArray(d.lines) ? tr("Ticket {no} could not be read again: {e}", { no: c.no, e: tr("The answer could not be read.") })
    : t.status === "void" ? tr("Ticket {no} has been voided. It cannot be this sale.", { no: c.no })
    : t.source !== "delardi" || S.mode !== a.mode ? tr("Ticket {no} is not a till sale of the same mode.", { no: c.no })
    : !allAgree(compareRows(a, d)) ? tr("Ticket {no} no longer agrees with this sale.", { no: c.no }) : null;
  if (why) { stillOff(why); return; }
  endAttempt();
  S.lastPosted = { ticket_id: t.ticket_id, ticket_no: t.ticket_no, display_no: shownNo(t), colibri_no: t.colibri_no || null, mode: a.mode, total: a.total };
  if (a.draft_id) loadDrafts();
  go("#/receipt/" + encodeURIComponent(t.ticket_id));
}
// Point 4: no match. Someone with Manage the till moves the frozen sale to a read-only open case; the till is free.
async function handOff() {
  const a = S.attempt;
  if (!a || a.state !== "unknown" || !S.rights.manage) return;
  if (S.mode === a.mode && (a.mode !== "live" || !checkFinished(a))) return;
  const yes = await kitConfirm({ title: tr("Hand off this unresolved sale?"),
    body: [summaryLine(a), tr("The sale moves to an open case with unknown status, kept in this tab, and the till is free for a new sale. The case is never posted again.")].filter(Boolean),
    changes: changesOf(a), ok: tr("Hand off the case"), lang: LANG });
  if (!yes || S.attempt !== a) return;
  if (!(await readDraft(a)) || S.attempt !== a) return;
  const cases = S.cases.concat([Object.assign({}, a, { handed_by: S.name, handed_at: new Date().toISOString() })]);
  if (!storeJSON(CASES_KEY, cases)) {
    storeJSON(CASES_KEY, S.cases.length ? S.cases : null);
    S.check = { id: a.id, state: "failed", err: tr("This tab could not keep the case, so the sale stays here.") };
    redrawOutcome();
    return;
  }
  S.cases = cases;
  const note = S.draftNote;
  endAttempt();
  S.draftNote = note;                         // what was found of its suspended sale goes on with the case (same id)
  S.sale = newSale(); S.lastPct = null;
  go("#/sale");
}
// Point 5: a test sale is never matched; a manager frees the till. Nothing is sent again.
async function discardTest() {
  const a = S.attempt;
  if (!a || a.mode !== "training" || S.mode !== "training" || !S.rights.manage) return;
  const yes = await kitConfirm({ title: tr("Discard this test sale?"),
    body: tr("The till is freed for a new sale. Nothing is sent again; a test ticket, if one was made, stays in Tickets."),
    changes: changesOf(a), ok: tr("Discard this test sale"), lang: LANG });
  if (!yes || S.attempt !== a || S.mode !== "training") return;
  if (!(await readDraft(a)) || S.attempt !== a) return;
  endAttempt();
  S.sale = newSale(); S.lastPct = null;
  go("#/sale");
}

// The line on the till after a kept sale could not be read at boot, until it is closed.
function lostLine() {
  if (!S.lostAttempt) return null;
  return el("div", { class: "notice oc-notice", id: "oc-lost", role: "alert" },
    el("p", { text: tr("A sale kept in this tab could not be read. If a sale was being sent, check Tickets before entering it again.") }),
    ocBtn("oc-lost-ok", tr("Close"), () => { S.lostAttempt = false; const n = $("#oc-lost"); if (n) n.remove(); }));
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
const CLOSE_REASONS = [["found", "Found in Tickets"], ["never", "The sale never happened, the client left"], ["other", "Other"]];
// Point 6: the suspended sale behind the case is read afresh before it is closed, and what was found is in the confirm.
async function closeCase(c) {
  if (!S.rights.manage) return;
  if (c.draft_id && (S.mode !== c.mode || !(await readDraft(c)))) return;   // not read: said in the band; the case stays
  if (!S.cases.some((x) => x.id === c.id)) return;
  let reason = null;
  const err = el("p", { class: "form-err", id: "close-case-err", role: "alert", hidden: true });
  const m = modal("close-case", tr("Close the case?"), [
    el("p", { text: tr("{pieces} · total {x} so'm", { pieces: piecesText(c.sale), x: fmtUZS(c.total) }) }),
    c.draft_id && S.draftNote && S.draftNote.id === c.id ? el("p", { class: "small", id: "close-case-draft", text: S.draftNote.text }) : null,
    el("fieldset", { class: "oc-reasons" }, el("legend", { class: "lbl", text: tr("Why is it closed?") }),
      CLOSE_REASONS.map(([v, t]) => el("label", { class: "opt" },
        el("input", { type: "radio", name: "case-reason", value: v, onchange: () => { reason = v; err.hidden = true; } }), el("span", { text: tr(t) })))),
    err,
    el("p", { class: "small", text: tr("Closing takes the case off this till. Nothing is posted, and nothing changes in Tickets.") }),
  ], [
    el("button", { type: "button", class: "btn primary", id: "close-case-ok", onclick: () => {
      if (!reason) { err.textContent = tr("Choose why the case is closed."); err.hidden = false; return; }
      const rest = S.cases.filter((x) => x.id !== c.id);
      if (!storeJSON(CASES_KEY, rest.length ? rest : null)) { err.textContent = tr("This tab could not keep the case, so the sale stays here."); err.hidden = false; return; }
      S.cases = rest;
      if (S.checking === c.id) S.checking = null;
      m.close();
      renderAll();
      toast(tr("Case closed: {r}.", { r: tr(CLOSE_REASONS.find((x) => x[0] === reason)[1]) }));
    } }, tr("Close the case")),
    el("button", { type: "button", class: "btn", onclick: () => m.close() }, tr("Cancel")),
  ], "confirm");
}
