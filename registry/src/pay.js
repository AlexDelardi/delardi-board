/* ===========================================================================
   Payment, posting and the receipt (spec §5.3)
   Cash, card (Uzcard, Humo, Visa) and bank transfer, in so'm, split across any
   number of rows. Post is offered only when the payments equal the total to
   the so'm, a seller is set and a client or Walk-in is chosen — the server
   checks all of it again; the button is a convenience, not the guard.
   ========================================================================= */
Object.assign(RU, {
  "Payment": "Оплата",
  "Cash": "Наличные",
  "Card": "Карта",
  "Transfer": "Перевод",
  "+ Cash": "+ Наличные",
  "+ Card ▾": "+ Карта ▾",
  "+ Transfer": "+ Перевод",
  "Card type": "Тип карты",
  "Amount": "Сумма",
  "Remove this payment": "Убрать этот платёж",
  "Paid": "Оплачено",
  "Remaining": "Осталось",
  "Overpaid by {x}": "Переплата {x}",
  "Balanced": "Сходится",
  "Era receipt no. (optional)": "Номер чека Era (необязательно)",
  "Colibri receipt no.": "Номер чека Colibri",
  "Colibri receipt no. (optional)": "Номер чека Colibri (необязательно)",
  "Type the Colibri receipt number.": "Введите номер чека Colibri.",
  "The number of this sale's receipt in Colibri. It ties the two records together.": "Номер чека этой продажи в Colibri. Он связывает две записи.",
  "← Back": "← Назад",
  "Post sale": "Провести продажу",
  "Choose the seller.": "Выберите продавца.",
  "Choose a client or Walk-in.": "Выберите клиента или «Без карты клиента».",
  "Add a payment.": "Добавьте оплату.",
  "Every payment needs an amount.": "У каждого платежа должна быть сумма.",
  "{x} still to pay.": "Осталось оплатить {x}.",
  "Overpaid by {x}.": "Переплата {x}.",
  "At most {n} payments.": "Не больше {n} платежей.",
  "Cash above {x} so'm:": "Наличными больше {x} сум:",
  "this payment should go by card.": "такую сумму лучше принять картой.",
  "Sale posted": "Продажа проведена",
  "Test sale posted": "Тестовая продажа проведена",
  "Loading the receipt…": "Загружаем чек…",
  "Could not load the receipt: {e}": "Не удалось загрузить чек: {e}",
  "Ticket {n} · total {t}": "Чек {n} · итого {t}",
  "Print": "Печать",
  "{n} on this sale": "{n} в продаже",
  "Add a payment": "Добавить оплату",
  "Card ▾": "Карта ▾",
  "Summary": "Состав продажи",
  "Left to pay": "Осталось оплатить",
  "Back to the sale": "Вернуться к продаже",
  "Post this as a real sale?": "Провести как настоящую продажу?",
  "It was begun in Training, and the till is Live now.": "Продажа начата в режиме обучения, а касса сейчас в боевом режиме.",
  "Post a real sale": "Провести настоящую",
  "Post this as a test sale?": "Провести как учебную продажу?",
  "It was begun in Live, and the till is in Training now. A test sale does not count.": "Продажа начата в боевом режиме, а касса сейчас в режиме обучения. Учебная продажа не учитывается.",
  "Post a test sale": "Провести учебную",
  "Do not post": "Не проводить",
  "Sale saved": "Продажа сохранена",
  "Print receipt": "Печать чека",
  "Receipt language": "Язык чека",
  "Ticket {n} · {t}": "Чек {n} · {t}",
  "The pieces are now marked as sold.": "Изделия отмечены как проданные.",
  "Training ticket — it will not appear in reports and is cleared before go-live.": "Тренировочный чек — в отчёты не попадёт и будет удалён перед запуском.",
  // the review before Post (wave 4.2a)
  "Review →": "Проверить →",
  "Review the sale": "Проверьте продажу",
  "Check everything. Posting cannot be undone here: a mistake needs a void.": "Проверьте всё. Проведённую продажу здесь не отменить: ошибку исправляет аннулирование.",
  "List price": "Цена по прайсу",
  "Net": "Нетто",
  "Payments": "Оплата",
  "Change the payment": "Изменить оплату",
  "Test sale: nothing real changes.": "Тестовая продажа: ничего реального не меняется.",
  // wave 4.2b: the new client, saved by the post
  "New client": "Новый клиент",
  "New client, saved in the CRM when you press Post sale.": "Новый клиент: сохранится в клиентской базе, когда вы нажмёте «Провести продажу».",
  "Training: the new client is not saved in the CRM. The test ticket keeps the name only.":
    "Обучение: новый клиент не сохраняется в клиентской базе. Тестовый чек хранит только имя.",
  "Phone": "Телефон",
  "Already on file": "Уже есть в базе",
  "This client may already be in the CRM. Nothing was posted.": "Похоже, этот клиент уже есть в базе. Продажа не проведена.",
  "Use {id} for this sale": "Указать {id} в продаже",
  "It is a different person": "Это другой человек",
  "Then press Post sale again.": "Затем снова нажмите «Провести продажу».",
  "New client {id} saved in the CRM.": "Новый клиент {id} сохранён в клиентской базе.",
  "Only someone who can add clients can post this sale with its new client. You can suspend it for them.":
    "Провести продажу с новым клиентом может только сотрудник, который может добавлять клиентов. Вы можете отложить её для него.",
  "Your account cannot add clients. Choose a client on file, or Walk-in.":
    "Ваша учётная запись не может добавлять клиентов. Выберите клиента из базы или «Без карты клиента».",
  "Write the client's name.": "Напишите имя клиента.",
  "That is not a phone number.": "Это не номер телефона.",
  "That date of birth is outside the plausible range.": "Такая дата рождения невозможна.",
  "Choose a current sales rep or the shared list.": "Выберите действующего продавца или общий список.",
});
const METHOD_LABEL = { cash: "Cash", card: "Card", transfer: "Transfer" };
const CARD_LABEL = { uzcard: "Uzcard", humo: "Humo", visa: "Visa" };
// A payment as the till names it (UX-03 F3). The database keeps a Visa card as method "visa" (pos_post_sale, as Colibri
// does) while the till sends method "card" with card type "visa": both become { method: "card", card_type: "visa" }, so
// they compare and read the same. Only a card carries a card type.
function payNorm(p) {
  const m = String((p && p.method) || "").trim().toLowerCase(), ct = String((p && p.card_type) || "").trim().toLowerCase() || null;
  if (m === "visa") return { method: "card", card_type: "visa", amount: Number(p.amount) };
  return { method: m, card_type: m === "card" ? ct : null, amount: Number(p && p.amount) };
}
const payLabel = (p) => { const n = payNorm(p); return tr(METHOD_LABEL[n.method] || n.method || "") + (n.card_type ? " · " + (CARD_LABEL[n.card_type] || n.card_type) : ""); };
let payMenuOpen = false;

function cashPaid() { return S.sale.payments.filter((p) => p.method === "cash").reduce((t, p) => t + (p.amount || 0), 0); }
function cashNoticeAt() { return (S.ref && S.ref.cash_notice_uzs) || 170000000; }
// Why Post is not offered yet — the first reason only, said in words.
// payBlocker: what keeps the sale from the review; postBlocker adds the 40% rule, which only Post itself is held by.
function postBlocker() {
  return payBlocker() || (over40Blocked() ? tr("A discount above 40% can be posted only by the administrator. You can still suspend this sale.") : null);
}
function payBlocker() {
  const s = S.sale, rem = saleTotal() - paidTotal();
  if (!s.lines.length) return tr("Add at least one piece.");
  if (!saleReady()) return saleBlocker() || tr("Every piece needs a price.");
  if (!s.seller) return tr("Choose the seller.");
  // wave 4.2b: a held new client this person cannot add: posted by someone who can, or another choice
  if (!s.walk_in && !s.client_id && !s.new_client && s.held_new) return tr("Only someone who can add clients can post this sale with its new client. You can suspend it for them.");
  if (!s.walk_in && !s.client_id && !s.new_client) return tr("Choose a client or Walk-in.");
  if (colibriMain() && blank(s.colibri_no)) return tr("Type the Colibri receipt number.");
  if (!s.payments.length) return tr("Add a payment.");
  if (s.payments.some((p) => !(p.amount > 0))) return tr("Every payment needs an amount.");
  if (s.payments.length > MAX_PAYMENTS) return tr("At most {n} payments.", { n: MAX_PAYMENTS });
  if (rem > 0) return tr("{x} still to pay.", { x: fmtUZS(rem) });
  if (rem < 0) return tr("Overpaid by {x}.", { x: fmtUZS(-rem) });
  return null;
}
function addPayment(method, card_type) {
  if (S.sale.payments.length >= MAX_PAYMENTS) { toast(tr("At most {n} payments.", { n: MAX_PAYMENTS }), true); return; }
  const rem = saleTotal() - paidTotal();
  S.sale.payments.push({ method, card_type: card_type || null, amount: rem > 0 ? rem : null });
  payMenuOpen = false;
  renderAll();
  const inputs = document.querySelectorAll(".pay-row input.amt");
  const last = inputs[inputs.length - 1];
  if (last && !touchDevice()) { last.focus(); last.select(); }
}
function refreshPay() {
  const total = saleTotal(), paid = paidTotal(), rem = total - paid;
  const sum = $("#pay-sum");
  if (sum) {
    sum.innerHTML = "";
    sum.append(...[
      el("div", { class: "ps-row" }, el("span", { text: tr("Paid") + " " }), el("b", { text: fmtUZS(paid) })),
      el("div", { class: "ps-row" }, el("span", { text: tr("Left to pay") + " " }), el("b", { text: fmtUZS(Math.max(rem, 0)) })),
      rem === 0 && paid > 0 ? el("div", { class: "ps-ok ok", text: "✓ " + tr("Balanced") })
        : rem < 0 ? el("div", { class: "ps-ok short", text: tr("Overpaid by {x}", { x: fmtUZS(-rem) }) }) : null,
    ].filter(Boolean));
  }
  const notice = $(".cash-notice");
  if (notice) notice.hidden = !(cashPaid() > cashNoticeAt());
  const why = payBlocker();
  const b = $("#to-review");
  if (b) { b.disabled = !!why; }
  const w = $("#why");
  if (w) w.textContent = why || "";
}
function renderPayRow(p, i) {
  // a text that is not accepted (a minus sign) stays on screen, marked, with no amount
  const take = (input) => {
    const r = readAmount(input.value);
    p.bad = r.invalid ? input.value : null;
    p.amount = r.invalid ? null : r.value;
    markInvalid(input, r.invalid);
    return r;
  };
  const amt = el("input", { type: "text", class: "amt", inputmode: "numeric", autocomplete: "off",
    value: p.bad ? p.bad : p.amount === null || p.amount === undefined ? "" : fmtUZS(p.amount), "aria-label": tr("Amount"),
    "aria-invalid": p.bad ? "true" : null,
    onfocus: (ev) => ev.target.select(),
    oninput: (ev) => { take(ev.target); refreshPay(); },
    onchange: (ev) => { if (!take(ev.target).invalid) ev.target.value = p.amount === null ? "" : fmtUZS(p.amount); refreshPay(); } });
  return el("li", { class: "pay-row" },
    el("div", { class: "p-m" }, tr(METHOD_LABEL[p.method]), p.card_type ? el("small", { text: "· " + CARD_LABEL[p.card_type] }) : null),
    amt,
    el("button", { type: "button", class: "btn subtle p-x", "aria-label": tr("Remove this payment"), title: tr("Remove this payment"),
      onclick: () => { S.sale.payments.splice(i, 1); renderAll(); } }, "✕"));
}
// Post (slice 6.0, U1-1 step A): the sale is frozen and kept in the tab, marked "sending", before the request goes; the
// answer decides one of three outcomes, shown across the top of the review (outcome-view.js). A second tap finds S.attempt set
// (freezeAttempt runs before the first await), so nothing page-wide is needed to block it: after a hand-off the till
// takes a new sale while the first request may still be on its way.
// A sale begun in one mode is never posted in the other without a word: a practice sale would become a real one.
async function otherModeOk() {
  const s = S.sale, now = S.mode;
  if (!s.made_in || s.made_in === now) return true;
  const ok = await kitConfirm(now === "live"
    ? { title: tr("Post this as a real sale?"), body: tr("It was begun in Training, and the till is Live now."), ok: tr("Post a real sale"), cancel: tr("Do not post"), lang: LANG }
    : { title: tr("Post this as a test sale?"), body: tr("It was begun in Live, and the till is in Training now. A test sale does not count."), ok: tr("Post a test sale"), cancel: tr("Do not post"), lang: LANG });
  if (!ok || S.sale !== s || S.mode !== now || S.locked) return false;   // changed while the question stood: Post again
  s.made_in = now;
  return true;
}
async function postSale() {
  if (S.attempt || postBlocker() || !(await otherModeOk()) || S.attempt || postBlocker()) return;
  const s = S.sale;
  const sale = {
    seller: s.seller,
    fiscal_ref: blank(s.fiscal_ref) ? null : s.fiscal_ref.trim(),
    colibri_no: blank(s.colibri_no) ? null : s.colibri_no.trim(),
    draft_id: s.draft_id || null,
    // one reason for the sale, sent only when a line is above 10% (the database keeps it only then)
    discount_reason: needsReason() && !blank(s.discount_reason) ? s.discount_reason.trim() : null,
    lines: s.lines.map((l) => ({ piece_id: l.piece_id, price_uzs: l.price_uzs, discount_pct: l.discount_pct || 0, net_uzs: l.net_uzs || null, seller: l.seller || null })),
    payments: s.payments.map((p) => ({ method: p.method, card_type: p.card_type || null, amount: p.amount })),
  };
  if (s.walk_in) sale.walk_in = true;
  else if (s.client_id) sale.client_id = s.client_id;
  else if (s.new_client) sale.new_client = newClientBody(s.new_client);   // wave 4.2b: made in the CRM by the post
  const a = freezeAttempt(sale);
  if (!a) return;                       // the tab could not keep it: said in the box, nothing sent
  const token = S.token;
  // Sent under its one-time reference (attempt.js), which settles it or asks about it. true only when the service is of
  // before the reference and posted nothing: the reference is off the kept copy, and the sale goes the old way below.
  if (!(await postOnce(a, token))) return;
  postingId = a.id;
  const timer = setTimeout(() => attemptUnknown(a.id, "timeout"), SEND_LIMIT_MS);
  let r = null, fault = null, answered = false;
  try { r = await api("post", { sale, expect_mode: a.mode }); answered = true; } catch (e) { fault = e; }
  clearTimeout(timer);
  if (postingId === a.id) postingId = null;
  // Stale answers are gated before they change anything (UX-03 F2): this attempt, still open, and the session it was
  // sent from: the same token, or none since (the page locked, here by this very 401, and nobody else signed in).
  const mine = !!S.attempt && S.attempt.id === a.id && sameName(a.account, S.name);
  // An answer set aside here still ends the wait (the timer is gone): this attempt, if still open on an unlocked page, is
  // unknown, never left "sending" (review P3-1). A locked page settles it at the next sign-in (outcomeBoot: "reloaded").
  const ignored = () => { if (S.attempt && S.attempt.id === a.id && !S.locked) attemptUnknown(a.id, "unexpected", fault && fault.status); };
  // A 401 is this request's own refusal: nothing was posted. The sale goes back to the account that sent it only.
  if (!answered && fault && fault.status === 401 && knownRefusal(fault)) {
    if (mine && (S.token === token || (S.locked && S.token === null))) attemptRefused(a, fault);
    else ignored();
    return;
  }
  // A late answer changes something only for this attempt, still open, in the same session it was sent from.
  if (!mine || S.locked || S.token !== token) { ignored(); return; }
  if (answered) attemptAnswered(a, r);
  else if (knownRefusal(fault)) attemptRefused(a, fault);
  else attemptUnknown(a.id, pageLeaving ? "reloaded" : faultKind(fault), fault && fault.status);
}
// "Already on file", when the sale is posted with a new client: the records found, each to use for this sale, or "a
// different person" (the CRM's own choice, kept with the sale).
function openOnFile(refs) {
  const nc = S.sale.new_client;
  const m = modal("on-file", tr("Already on file"), [
    el("p", { text: tr("This client may already be in the CRM. Nothing was posted.") }),
    el("p", { class: "small", text: nc.name + (nc.phone ? " · " + nc.phone : "") }),
    el("div", { class: "on-file-list" }, [...new Set(refs)].map((id) => el("button", { type: "button", class: "btn primary on-file-use", "data-id": id,
      onclick: async () => {
        m.close();
        const s = S.sale;
        s.client_id = id; s.client_name = null; s.new_client = null; s.held_new = null; s.walk_in = false;
        renderAll();
        if (S.crm) {
          try { const c = await call("client", { id }); if (S.sale.client_id === id) { S.sale.client_name = cardName(c); renderAll(); } } catch (x) { /* the reference will do */ }
        }
      } }, tr("Use {id} for this sale", { id })))),
    el("p", { class: "small", text: tr("Then press Post sale again.") }),
  ], [
    el("button", { type: "button", class: "btn", id: "on-file-other", onclick: () => { if (S.sale.new_client) S.sale.new_client.force = true; m.close(); renderAll(); } },
      tr("It is a different person")),
    el("button", { type: "button", class: "btn subtle", onclick: () => m.close() }, tr("Cancel")),
  ]);
}
function renderPay(main) {
  if (S.attempt) { go("#/review"); return; }       // frozen while its outcome is unknown (U1-1)
  const s = S.sale;
  if (!S.rights.post) { main.append(el("div", { class: "notice", text: tr("Your account cannot make sales.") })); return; }
  if (!s.lines.length) { go("#/sale"); return; }
  const who = el("div", { class: "pay-who" }, sellerSelect());
  renderClientSlot(who);
  const fiscal = el("input", { type: "text", id: "fiscal", maxlength: "60", autocomplete: "off", value: s.fiscal_ref || "",
    oninput: (ev) => { s.fiscal_ref = ev.target.value; } });
  const colibri = el("input", { type: "text", id: "colibri-no", maxlength: "40", autocomplete: "off", autocapitalize: "characters", spellcheck: "false",
    value: s.colibri_no || "", "aria-required": colibriMain() ? "true" : null,
    title: tr("The number of this sale's receipt in Colibri. It ties the two records together."),
    oninput: (ev) => { s.colibri_no = ev.target.value; refreshPay(); } });
  const add = el("div", { class: "pay-add" },
    el("button", { type: "button", class: "btn", id: "add-cash", onclick: () => addPayment("cash") }, tr("Cash")),
    el("button", { type: "button", class: "btn", id: "add-card", "aria-expanded": payMenuOpen ? "true" : "false",
      onclick: () => { payMenuOpen = !payMenuOpen; renderAll(); } }, tr("Card ▾")),
    el("button", { type: "button", class: "btn", id: "add-transfer", onclick: () => addPayment("transfer") }, tr("Transfer")),
    payMenuOpen ? el("div", { class: "card-menu", role: "group", "aria-label": tr("Card type") },
      ["uzcard", "humo", "visa"].map((c) => el("button", { type: "button", class: "btn", "data-card": c,
        onclick: () => addPayment("card", c) }, CARD_LABEL[c]))) : null);
  const clientText = s.walk_in ? walkInText() : s.client_id ? (s.client_name || s.client_id) : s.new_client ? s.new_client.name + " · " + tr("New client") : s.held_new ? saleClientText(s) : "—";
  main.append(screenBox("screen-pay", false,
    refusalBox(),
    el("div", { class: "pay-layout" },
      frame(tr("Payment"), { class: "pay-main", level: "h1", aside: el("span", { class: "small", text: tr("{n} on this sale", { n: pl(s.lines.length, "piece") }) }) },
        who,
        el("div", { class: "pay-block" }, el("span", { class: "lbl", text: tr("Add a payment") }), add),
        el("ul", { class: "pay-rows", id: "pay-rows" }, s.payments.map(renderPayRow)),
        el("div", { class: "pay-refs" },
          el("label", { class: "fiscal", for: "colibri-no" }, el("span", { class: "lbl", text: tr(colibriMain() ? "Colibri receipt no." : "Colibri receipt no. (optional)") }), colibri),
          el("label", { class: "fiscal", for: "fiscal" }, el("span", { class: "lbl", text: tr("Era receipt no. (optional)") }), fiscal)),
        el("div", { class: "notice cash-notice", role: "note", hidden: true },
          el("b", { text: tr("Cash above {x} so'm:", { x: fmtUZS(cashNoticeAt()) }) }), " ", tr("this payment should go by card."))),
      frame(tr("Summary"), { class: "pay-side" },
        el("ul", { class: "ps-lines" }, s.lines.map((l) => el("li", { class: "ps-line" },
          el("span", { text: [l.brand, pieceName(l)].filter(Boolean).join(" · ") }),
          el("span", { class: "money", text: fmtUZS(lineNet(l)) })))),
        el("div", { class: "ps-block" },
          el("div", { class: "ps-row" }, el("span", { text: tr("Client") }), el("b", { text: clientText })),
          el("div", { class: "ps-row" }, el("span", { text: tr("Seller") }), el("b", { text: s.seller || "—" }))),
        totalRow("To pay", saleTotal(), "total"),
        el("div", { class: "ps-sum", id: "pay-sum", "aria-live": "polite" }),
        over40Note(),
        el("div", { class: "ps-acts" },
          el("span", { class: "why", id: "why" }),
          el("button", { type: "button", class: "btn primary big", id: "to-review", disabled: true, onclick: () => { if (!payBlocker()) go("#/review"); } }, tr("Review →")),
          el("button", { type: "button", class: "btn", id: "back", onclick: () => go("#/sale") }, tr("Back to the sale")))))));
  refreshPay();
  outcomeInView();
}
// The total of the sale, its word at the left: the summary of the payment and of the review.
function totalRow(label, n, id) {
  return el("div", { class: "ps-total" }, el("span", { class: "h2", text: tr(label) }),
    el("div", { class: "keynum", id: id || null }, fmtUZS(n), el("small", { text: tr("so'm") })));
}

/* ------------------------------------------------------------------ review
   Wave 4.2a: one screen with everything that will be posted, where "Post sale" is pressed. It is the confirm for Post
   (Tools_Design_Guideline_v3: the review step replaces the kit's confirm). Back returns to the sale, or to the
   payment, with everything kept. Reached only from a payment that balances; otherwise it sends the person back. */
function refreshReview() {
  const why = postBlocker();
  const b = $("#post");
  if (b) { b.disabled = !!why; b.textContent = tr("Post sale"); }
  const w = $("#review-why");
  if (w) w.textContent = payBlocker() || "";     // the 40% rule has its own message (#over40) just above
}
// The sale as it will be (or was) posted, in two frames. Left: the pieces, the discount reason, the payments, the seller
// and the receipt numbers. o: { title, note, id, class, about }; about: the piece a refusal is about (outcome-view.js
// refusalAbout), whose line then shows the price in Inventory beside the one in the sale, or that it is not in stock.
kitFold("rv-lines", 520);                          // up to 520 px of room each piece is a block (ui/fold.js)
function reviewSale(s, o) {
  const money = (n) => el("span", { class: "money", text: fmtUZS(n) });
  const head = el("tr", {}, [["Piece", ""], ["List price", "r"], ["Discount", "r"], ["Net", "r"]]
    .map(([h, c]) => el("th", { scope: "col", class: c || null, text: tr(h) })));
  const a = o.about;
  const rows = s.lines.map((l) => {
    const off = a && a.line === l ? a : null;
    return el("tr", { class: "rv-line" + (off ? " rv-off" : "") },
      el("th", { scope: "row", class: "rv-piece" },
        el("div", { class: "rv-t", text: [l.brand, pieceName(l)].filter(Boolean).join(" · ") }),
        el("div", { class: "rv-s", text: [l.serial, l.seller ? tr("Seller: {s}", { s: l.seller }) : null].filter(Boolean).join(" · ") }),
        off && off.kind === "stock" ? el("div", { class: "rv-s rv-bad", text: tr("Not in stock") }) : null),
      el("td", { class: "r", "data-label": tr("List price") }, off && off.kind === "price"
        ? el("div", { class: "rv-pair" }, el("span", { class: "k", text: tr("In the sale") }), money(l.price_uzs),
          el("span", { class: "k", text: tr("In Inventory") }), el("span", { class: "money rv-bad", text: fmtUZS(off.price) }))
        : money(l.price_uzs)),
      el("td", { class: "r rv-pct" + (Number(l.discount_pct) > 10 ? " high" : ""), "data-label": tr("Discount"),
        text: Number(l.discount_pct) ? pctText(l.discount_pct) + "%" : "—" }),
      el("td", { class: "r rv-net", "data-label": tr("Net") }, money(lineNet(l))));
  });
  return frame(o.title, { id: o.id, class: "rv-main" + (o.class ? " " + o.class : ""), level: "h1" },
    o.note,
    el("table", { class: "tbl rv-lines", id: "review-lines", "aria-label": o.title }, el("thead", {}, head), el("tbody", {}, rows)),
    needsReason(s) ? el("dl", { class: "tk-meta rv-reason" }, reviewFact("Discount reason", (s.discount_reason || "").trim(), "review-reason")) : null,
    el("div", {}, el("h2", { class: "h2", text: tr("Payments") }), reviewPays(s)),
    el("dl", { class: "tk-meta rv-meta" },
      reviewFact("Seller", s.seller || "—", "review-seller"),
      blank(s.colibri_no) ? null : reviewFact("Colibri receipt no.", s.colibri_no.trim()),
      blank(s.fiscal_ref) ? null : reviewFact("Era receipt no.", s.fiscal_ref.trim())));
}
const reviewFact = (k, v, id) => el("div", { class: "kv", id: id || null }, el("dt", { text: tr(k) }), el("dd", { text: v }));
function reviewPays(s) {
  return el("ul", { class: "ps-lines rv-pays", id: "review-pays" }, s.payments.map((p) => el("li", { class: "ps-row" },
    el("span", { text: tr(METHOD_LABEL[p.method]) + (p.card_type ? " · " + CARD_LABEL[p.card_type] : "") }), el("b", { text: fmtUZS(p.amount) }))));
}
// Right: the client, the total, and what can be done. withClient false: the client is left out (a manager without the
// Clients right looking at another person's frozen sale, U1-1 point 7).
const PERSON = '<svg viewBox="0 0 20 20" width="28" height="28" aria-hidden="true"><circle cx="10" cy="6.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3 18c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
function reviewSide(s, total, withClient, ...kids) {
  const nc = s.new_client, fact = (k, v, id, cls) => el("div", { id }, el("dt", { class: "sr-only", text: tr(k) }), el("dd", { class: cls, text: v }));
  return el("aside", { class: "frame pay-side rv-side", "aria-label": tr("Summary") },
    withClient ? [el("h2", { class: "h2", text: tr("Client") }),
      el("div", { class: "rv-client" }, el("span", { class: "rv-who", html: PERSON }), el("dl", {},
        fact("Client", saleClientText(s), "review-client", "item"),
        // wave 4.2b: what will be saved in the CRM, and when (never in training)
        nc && !blank(nc.phone) ? fact("Phone", nc.phone, "review-client-phone", "small") : null))] : null,
    kids[0],
    totalRow("Total", total, "review-total"),
    kids.slice(1));
}
function renderReview(main) {
  if (S.attempt) { renderFrozen(main); return; }   // a sale sent and not yet known: frozen (U1-1)
  const s = S.sale;
  if (!S.rights.post) { main.append(el("div", { class: "notice", text: tr("Your account cannot make sales.") })); return; }
  if (!s.lines.length) { go("#/sale"); return; }
  if (payBlocker()) { go("#/pay"); return; }
  const nc = s.new_client;
  // a changed price or a piece no longer in stock: posting again would be refused again, so the only way on is back
  const about = refusalAbout(), toSale = () => go("#/sale");
  main.append(screenBox("screen-review", true,
    refusalBox(),
    el("div", { class: "rv-layout" + (about ? " rv-stuck" : "") },
      reviewSale(s, { title: tr("Review the sale"), about, note: about ? null : [
        el("p", { class: "rv-note small", text: tr("Check everything. Posting cannot be undone here: a mistake needs a void.") }),
        S.mode === "training" ? el("p", { class: "tk-train-note", text: tr("Test sale: nothing real changes.") }) : null] }),
      reviewSide(s, saleTotal(), true,
        nc ? el("p", { class: "notice rv-new-client", id: "review-new-client", role: "note",
          text: S.mode === "training" ? tr("Training: the new client is not saved in the CRM. The test ticket keeps the name only.")
            : tr("New client, saved in the CRM when you press Post sale.") }) : null,
        about ? null : over40Note(),
        el("div", { class: "ps-acts" },
          el("span", { class: "why", id: "review-why" }),
          about ? el("button", { type: "button", class: "btn primary big", id: "back", onclick: toSale }, tr("Back to the sale")) : [
            el("button", { type: "button", class: "btn primary big", id: "post", disabled: true, onclick: postSale }, tr("Post sale")),
            el("button", { type: "button", class: "btn", id: "back", onclick: toSale }, tr("Back to the sale")),
            el("button", { type: "button", class: "btn", id: "back-pay", onclick: () => go("#/pay") }, tr("Change the payment"))]))),
    // up to 899 px the total and the only way on stay in reach at the bottom (css/pay.css shows one of the two)
    about ? el("div", { class: "rv-foot" }, totalRow("Total", saleTotal()),
      el("button", { type: "button", class: "btn primary big", id: "back-foot", onclick: toSale }, tr("Back to the sale"))) : null));
  refreshReview();
  outcomeInView();
}

/* ----------------------------------------------------------------- receipt
   receipt_text is what the database stored with the ticket (pos_receipt_text);
   it is shown as written, each kind of line given its own style. */
function receiptLines(text) {
  const rows = String(text || "").split("\n");
  const out = [];
  let stage = "head", afterBrand = false;
  rows.forEach((t, i) => {
    let cls = "rc-line", node = null;
    const amount = /^(.*?)\s+(-?\d{1,3}(?: \d{3})*)$/.exec(t);
    if (i === 0 && /^(TRAINING|УЧЕБНЫЙ)/.test(t)) cls += " rc-train";
    else if (t === "DELARDI") { cls += " rc-brand"; afterBrand = true; }
    else if (afterBrand) { cls += " rc-addr"; afterBrand = false; }
    else if (/^(Ticket|Чек) /.test(t)) cls += " rc-ticket";
    else if (/^(Seller|Client|Продавец|Клиент): /.test(t)) { cls += " rc-who"; stage = "items"; }
    else if (/^(Total|Итого) /.test(t) && amount) { stage = "pays"; node = el("div", { class: "rc-total" }, el("span", { text: amount[1] }), el("span", { class: "money", text: amount[2] })); }
    else if (stage === "pays" && amount) node = el("div", { class: "rc-pay" }, el("span", { text: amount[1] }), el("span", { class: "money", text: amount[2] }));
    else if (stage === "items") cls += / = /.test(t) ? " rc-amt" : /^(Ref\. |S\/N |Арт\. |С\/Н )/.test(t) ? " rc-detail" : " rc-item";
    out.push(node || el("div", { class: cls, text: t }));
  });
  return out;
}
/* Receipt language: follows the screen unless the seller picks EN or RU for this
   receipt (S.rcLang remembers the pick for one ticket). The database prints the
   receipt in the language asked for; the stored copy stays as posted. */
function rcLangFor(id) { return S.rcLang && S.rcLang.id === id ? S.rcLang.lang : LANG; }
function rcLangSwitch(id, onPick) {
  const cur = rcLangFor(id);
  const b = (code) => el("button", { type: "button", class: "btn rc-lang-btn", lang: code, "aria-pressed": cur === code ? "true" : "false",
    onclick: () => { if (rcLangFor(id) === code) return; S.rcLang = { id, lang: code }; onPick(code); } }, code.toUpperCase());
  return el("div", { class: "rc-lang", id: "rc-lang", role: "group", "aria-label": tr("Receipt language") },
    el("span", { class: "lbl", text: tr("Receipt language") }), b("en"), b("ru"));
}
async function renderReceipt(main, id) {
  const wrap = el("div", { class: "screen receipt-wrap", id: "screen-receipt" }, el("p", { class: "loading", text: tr("Loading the receipt…") }));
  main.append(wrap);
  let doc = null, failed = null;
  try { doc = await api("ticket", { ticket_id: id, lang: rcLangFor(id) }); } catch (e) { failed = e; }
  if (!wrap.isConnected) return;                 // the screen changed meanwhile
  wrap.innerHTML = "";
  const t = doc && doc.ticket;
  const p = S.lastPosted && S.lastPosted.ticket_id === id ? S.lastPosted : null;
  const training = t ? t.source === "training" : (S.lastPosted && S.lastPosted.mode === "training");
  const ticketNo = t ? shownNo(t) : shownNo(S.lastPosted);
  const total = p ? p.total : doc && doc.lines && doc.lines.length ? docTotal(doc.lines) : null;
  let card;
  if (t) {
    card = el("article", { class: "receipt", "aria-label": shownNo(t) },
      el("div", { class: "rc-mast" }, el("img", { src: LOGO_WORDMARK, alt: "Delardi" })),
      el("div", { class: "rc-body" }, receiptLines(t.receipt_text),
        el("img", { class: "rc-mono", src: LOGO_MONO, alt: "" })));
  } else {
    // Posted, but the receipt cannot be read (no right to look up sales, or no connection).
    card = el("article", { class: "receipt" },
      el("div", { class: "rc-mast" }, el("img", { src: LOGO_WORDMARK, alt: "Delardi" })),
      el("div", { class: "rc-body" },
        training ? el("div", { class: "rc-line rc-train", text: rcLangFor(id) === "ru" ? "УЧЕБНЫЙ ЧЕК — НЕ ПРОДАЖА" : "TRAINING — NOT A SALE" }) : null,
        p ? el("div", { class: "rc-line rc-ticket", text: tr("Ticket {n} · total {t}", { n: shownNo(p), t: fmtUZS(p.total) }) }) : null,
        el("div", { class: "rc-line rc-who", text: tr("Could not load the receipt: {e}", { e: failed ? failed.message : "" }) })));
  }
  wrap.append(
    el("div", { class: "frame receipt-stage" }, card),
    el("aside", { class: "frame saved-panel" },
      el("span", { class: "lbl", text: tr("Posted") }),
      el("h1", { class: "title", text: tr("Sale saved") }),
      el("p", { class: "saved-line", text: tr("Ticket {n} · {t}", { n: ticketNo, t: total === null ? "" : fmtUZS(total) + " " + tr("so'm") }).replace(/ · $/, "") +
        "." + (training ? "" : " " + tr("The pieces are now marked as sold.")) }),
      training ? el("div", { class: "notice", role: "note", text: tr("Training ticket — it will not appear in reports and is cleared before go-live.") }) : null,
      el("div", { class: "saved-actions" },
        t ? rcLangSwitch(id, () => { wrap.remove(); renderReceipt(main, id); }) : null,
        // posted, the receipt did not load: read it again (nothing is sent again, U1-1)
        t ? null : el("button", { type: "button", class: "btn", id: "receipt-again", onclick: () => { wrap.remove(); renderReceipt(main, id); } }, tr("Load the receipt again")),
        el("button", { type: "button", class: "btn", id: "print-receipt", onclick: () => window.print() }, tr("Print receipt")),
        el("button", { type: "button", class: "btn primary big", id: "new-sale",
          onclick: () => { S.sale = newSale(); S.lastPct = null; S.rcLang = null; payMenuOpen = false; go("#/sale"); } }, tr("New sale")))));
}
