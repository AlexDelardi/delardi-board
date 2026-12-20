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
  "Posting…": "Проводим…",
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
  "Summary": "Итог",
  "Left to pay": "Осталось оплатить",
  "Back to the sale": "Вернуться к продаже",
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
  "Net": "К оплате",
  "Payments": "Оплаты",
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
let payMenuOpen = false, posting = false;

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
  if (S.sale.payments.length >= MAX_PAYMENTS) { toast(tr("At most {n} payments.", { n: MAX_PAYMENTS })); return; }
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
// answer decides one of three outcomes, shown in the box beside the total (outcome.js part of this file, below).
async function postSale() {
  if (posting || S.attempt || postBlocker()) return;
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
  posting = true;
  const token = S.token;
  const timer = setTimeout(() => attemptUnknown(a.id, "timeout"), SEND_LIMIT_MS);
  let r = null, fault = null, answered = false;
  try { r = await api("post", { sale, expect_mode: a.mode }); answered = true; } catch (e) { fault = e; }
  clearTimeout(timer);
  posting = false;
  // A 401 is this request's own refusal: nothing was posted, whatever happened to the page meanwhile.
  if (!answered && fault && fault.status === 401 && knownRefusal(fault)) { if (S.attempt && S.attempt.id === a.id) attemptRefused(a, fault); return; }
  // A late answer changes something only for this attempt, still open, in the same session it was sent from.
  if (!S.attempt || S.attempt.id !== a.id || S.locked || S.token !== token) return;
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
  main.append(el("section", { class: "sheet", id: "screen-pay" },
    el("div", { class: "pay-layout" },
      el("div", { class: "pay-main" },
        el("div", { class: "pay-title" },
          el("h1", { class: "title", text: tr("Payment") }),
          el("span", { class: "small", text: tr("{n} on this sale", { n: pl(s.lines.length, "piece") }) })),
        who,
        el("div", { class: "pay-block" }, el("span", { class: "lbl", text: tr("Add a payment") }), add),
        el("ul", { class: "pay-rows", id: "pay-rows" }, s.payments.map(renderPayRow)),
        el("div", { class: "pay-refs" },
          el("label", { class: "fiscal", for: "colibri-no" }, el("span", { class: "lbl", text: tr(colibriMain() ? "Colibri receipt no." : "Colibri receipt no. (optional)") }), colibri),
          el("label", { class: "fiscal", for: "fiscal" }, el("span", { class: "lbl", text: tr("Era receipt no. (optional)") }), fiscal)),
        el("div", { class: "notice cash-notice", role: "note", hidden: true },
          el("b", { text: tr("Cash above {x} so'm:", { x: fmtUZS(cashNoticeAt()) }) }), " ", tr("this payment should go by card."))),
      el("aside", { class: "pay-side", "aria-label": tr("Summary") },
        el("span", { class: "lbl", text: tr("Summary") }),
        el("ul", { class: "ps-lines" }, s.lines.map((l) => el("li", { class: "ps-line" },
          el("span", { text: [l.brand, pieceName(l)].filter(Boolean).join(" · ") }),
          el("span", { class: "money", text: fmtUZS(lineNet(l)) })))),
        el("div", { class: "ps-block" },
          el("div", { class: "ps-row" }, el("span", { text: tr("Client") }), el("b", { text: clientText })),
          el("div", { class: "ps-row" }, el("span", { text: tr("Seller") }), el("b", { text: s.seller || "—" }))),
        el("div", { class: "ps-block" },
          el("span", { class: "lbl", text: tr("To pay") }),
          el("div", { class: "keynum", id: "total" }, fmtUZS(saleTotal()), el("small", { text: tr("so'm") })),
          el("div", { class: "ps-sum", id: "pay-sum", "aria-live": "polite" })),
        refusalBox(),
        over40Note(),
        el("span", { class: "why", id: "why" }),
        el("button", { type: "button", class: "btn primary big", id: "to-review", disabled: true, onclick: () => { if (!payBlocker()) go("#/review"); } }, tr("Review →")),
        el("button", { type: "button", class: "btn", id: "back", onclick: () => go("#/sale") }, tr("Back to the sale"))))));
  refreshPay();
}

/* ------------------------------------------------------------------ review
   Wave 4.2a: one screen with everything that will be posted, where "Post sale" is pressed. It is the confirm for Post
   (Tools_Design_Guideline_v3: the review step replaces the kit's confirm). Back returns to the sale, or to the
   payment, with everything kept. Reached only from a payment that balances; otherwise it sends the person back. */
function refreshReview() {
  const why = postBlocker();
  const b = $("#post");
  if (b) { b.disabled = !!why || posting; if (!posting) b.textContent = tr("Post sale"); }
  const w = $("#review-why");
  if (w) w.textContent = payBlocker() || "";     // the 40% rule has its own message (#over40) just above
}
// The sale as it will be (or was) posted: the lines table and the details under it. withClient false: the client is left
// out (a manager without the Clients right looking at another person's frozen sale, U1-1 point 7).
function reviewMain(s, withClient) {
  const money = (n) => el("span", { class: "money", text: fmtUZS(n) });
  const head = el("tr", {}, [["Piece", ""], ["List price", "r"], ["Discount", "r"], ["Net", "r"]]
    .map(([h, c]) => el("th", { scope: "col", class: c || null, text: tr(h) })));
  const rows = s.lines.map((l) => el("tr", { class: "rv-line" },
    el("td", { class: "rv-piece" },
      el("div", { class: "rv-t", text: [l.brand, pieceName(l)].filter(Boolean).join(" · ") }),
      el("div", { class: "rv-s", text: [l.serial, l.seller ? tr("Seller: {s}", { s: l.seller }) : null].filter(Boolean).join(" · ") })),
    el("td", { class: "r", "data-label": tr("List price") }, money(l.price_uzs)),
    el("td", { class: "r rv-pct" + (Number(l.discount_pct) > 10 ? " high" : ""), "data-label": tr("Discount"),
      text: Number(l.discount_pct) ? pctText(l.discount_pct) + "%" : "—" }),
    el("td", { class: "r rv-net", "data-label": tr("Net") }, money(lineNet(l)))));
  const kv = (k, v, id) => el("div", { class: "kv", id: id || null }, el("dt", { text: tr(k) }), el("dd", { text: v }));
  const nc = s.new_client;
  return [
    el("table", { class: "tbl rv-lines", id: "review-lines", "aria-label": tr("Review the sale") }, el("thead", {}, head), el("tbody", {}, rows)),
    needsReason(s) ? el("dl", { class: "tk-meta rv-reason" }, kv("Discount reason", (s.discount_reason || "").trim(), "review-reason")) : null,
    el("dl", { class: "tk-meta rv-meta" },
      kv("Seller", s.seller || "—", "review-seller"),
      withClient ? kv("Client", saleClientText(s), "review-client") : null,
      // wave 4.2b: what will be saved in the CRM, and when (never in training)
      withClient && nc && !blank(nc.phone) ? kv("Phone", nc.phone, "review-client-phone") : null,
      blank(s.colibri_no) ? null : kv("Colibri receipt no.", s.colibri_no.trim()),
      blank(s.fiscal_ref) ? null : kv("Era receipt no.", s.fiscal_ref.trim())),
  ];
}
function reviewPays(s) {
  return el("ul", { class: "ps-lines", id: "review-pays" }, s.payments.map((p) => el("li", { class: "ps-row" },
    el("span", { text: tr(METHOD_LABEL[p.method]) + (p.card_type ? " · " + CARD_LABEL[p.card_type] : "") }), el("b", { text: fmtUZS(p.amount) }))));
}
function renderReview(main) {
  if (S.attempt) { renderFrozen(main); return; }   // a sale sent and not yet known: frozen (U1-1)
  const s = S.sale;
  if (!S.rights.post) { main.append(el("div", { class: "notice", text: tr("Your account cannot make sales.") })); return; }
  if (!s.lines.length) { go("#/sale"); return; }
  if (payBlocker()) { go("#/pay"); return; }
  const nc = s.new_client;
  main.append(el("section", { class: "sheet", id: "screen-review" },
    el("div", { class: "sheet-head" }, el("h1", { text: tr("Review the sale") })),
    el("p", { class: "rv-note small", text: tr("Check everything. Posting cannot be undone here: a mistake needs a void.") }),
    S.mode === "training" ? el("p", { class: "tk-train-note", text: tr("Test sale: nothing real changes.") }) : null,
    el("div", { class: "rv-layout" },
      el("div", { class: "rv-main" },
        reviewMain(s, true),
        nc ? el("p", { class: "notice rv-new-client", id: "review-new-client", role: "note",
          text: S.mode === "training" ? tr("Training: the new client is not saved in the CRM. The test ticket keeps the name only.")
            : tr("New client, saved in the CRM when you press Post sale.") }) : null),
      el("aside", { class: "pay-side rv-side", "aria-label": tr("Summary") },
        el("span", { class: "lbl", text: tr("Total") }),
        el("div", { class: "keynum", id: "review-total" }, fmtUZS(saleTotal()), el("small", { text: tr("so'm") })),
        el("div", { class: "ps-block" }, el("span", { class: "lbl", text: tr("Payments") }), reviewPays(s)),
        refusalBox(),
        over40Note(),
        el("span", { class: "why", id: "review-why" }),
        el("button", { type: "button", class: "btn primary big", id: "post", disabled: true, onclick: postSale }, tr("Post sale")),
        el("button", { type: "button", class: "btn", id: "back", onclick: () => go("#/sale") }, tr("Back to the sale")),
        el("button", { type: "button", class: "btn", id: "back-pay", onclick: () => go("#/pay") }, tr("Change the payment"))))));
  refreshReview();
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
  const wrap = el("div", { class: "receipt-wrap", id: "screen-receipt" }, el("p", { class: "loading", text: tr("Loading the receipt…") }));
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
    el("div", { class: "receipt-stage" }, card),
    el("aside", { class: "saved-panel" },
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
   - Not found in Tickets (Manage the till) moves the frozen sale to a read-only open case (CASES_KEY) and frees the
     till. A case is never posted again; a manager closes it with a reason.
   Everything is kept in this tab only: a closed tab or another device cannot remind anyone (README).
   ========================================================================= */
Object.assign(RU, {
  "Sending": "Отправка",
  "Sending the sale… Do not post it again and do not close this page.": "Отправляем продажу… Не проводите её повторно и не закрывайте страницу.",
  "Status unknown": "Статус неизвестен",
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
  "Not found in Tickets": "В Чеках не найдено",
  "Discard this test sale": "Удалить эту тестовую продажу",
  "Switch back to {mode} to check": "Вернуть режим «{mode}», чтобы проверить",
  "The till is now in {now}; this sale was sent in {then}. It can be checked only in {then}.":
    "Касса сейчас в режиме «{now}», а продажа отправлена в режиме «{then}». Проверить её можно только в режиме «{then}».",
  "Your account cannot look up sales. Ask a manager to check Tickets.": "Ваша учётная запись не может просматривать продажи. Попросите управляющего проверить Чеки.",
  "This sale was sent and cannot be changed until its outcome is known.": "Продажа отправлена, и её нельзя изменить, пока неизвестен результат.",
  "A sale by {name}": "Продажа: {name}",
  "The sale as it was sent, read-only. It is not posted again from here.": "Продажа в том виде, в каком была отправлена, только просмотр. Отсюда она повторно не проводится.",
  "A sale by {name} has an unknown status.": "Статус продажи, которую провёл(а) {name}, неизвестен.",
  "A new sale can start once someone with Manage the till has checked Tickets or handed it off.":
    "Новую продажу можно начать, когда сотрудник с правом управления кассой проверит Чеки или передаст её.",
  "Checking Tickets…": "Проверяем Чеки…",
  "The check could not finish: {e}": "Проверка не завершилась: {e}",
  "The list of tickets could not be read.": "Список чеков не удалось прочитать.",
  "The list of tickets changed while it was read.": "Список чеков изменился во время чтения.",
  "Ticket {no} could not be read.": "Чек {no} не удалось прочитать.",
  "{n} read since {d}; {m} with the same total.": "{n} с {d}; с той же суммой: {m}.",
  "No ticket agrees with this sale.": "Ни один чек не совпадает с этой продажей.",
  "One ticket agrees with this sale: {no}.": "С этой продажей совпадает один чек: {no}.",
  "{n} tickets agree with this sale, so the till cannot tell which one it is.": "С этой продажей совпадают {n} чека, поэтому касса не может определить, какой из них её.",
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
  "Suspended sale #{n} is still on file, as it was sent.": "Отложенная продажа №{n} на месте, как при отправке.",
  "Suspended sale #{n} is kept with this sale; it is not re-created or cancelled.": "Отложенная продажа №{n} хранится с этой продажей; она не создаётся заново и не отменяется.",
  "Not found in Tickets?": "В Чеках не найдено?",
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
});
PL.unknownSale = { en: ["sale with unknown status", "sales with unknown status"],
  ru: ["продажа с неизвестным статусом", "продажи с неизвестным статусом", "продаж с неизвестным статусом"] };
PL.difference = { en: ["point", "points"], ru: ["пункт", "пункта", "пунктов"] };
PL.tkRead = { en: ["ticket", "tickets"], ru: ["чек", "чека", "чеков"] };

const ATTEMPT_KEY = "sales_post_attempt";   // sessionStorage, this tab only: the sale sent and not yet known
const CASES_KEY = "sales_open_cases";       // sessionStorage, this tab only: the handed-off sales with unknown status
const SEND_LIMIT_MS = 30000;                // no answer after this: status unknown
const TICKET_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// S.attempt: { id, state: "sending" | "unknown", why, status, at, account, mode, sale, lastPct, total, draft_id, sent }
// S.cases: open cases, each an attempt plus { handed_by, handed_at }
// S.refusal: { text, sale, stored }: the last attempt's refusal, shown while that sale is on screen
// S.check: the till's own search for one attempt or case: { id, state: "running" | "failed" | "done", err, seen, results, note }
// S.checking: the id of the attempt or case the Tickets screen is checking; S.draftNote: { id, text } (point 6)
S.attempt = null; S.cases = []; S.refusal = null; S.check = null; S.checking = null; S.draftNote = null;
let checkSeq = 0;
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
function readJSON(key) { try { return JSON.parse(sessionStorage.getItem(key) || "null"); } catch (e) { return null; } }
const validAttempt = (a) => !!(a && typeof a === "object" && typeof a.id === "string" && a.sale && Array.isArray(a.sale.lines) &&
  Array.isArray(a.sale.payments) && (a.mode === "live" || a.mode === "training") && typeof a.total === "number");
const modeName = (m) => tr(m === "live" ? "Live" : "Training");
const stamp = (iso) => fmtDate(iso) + " " + fmtTime(iso);
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase() && !blank(a);
const piecesText = (s) => s.lines.map((l) => [l.brand, pieceName(l), l.serial].filter(Boolean).join(" ")).join("; ");
// The Tashkent day of a moment, as the ticket filters take it (YYYY-MM-DD).
function tkDayOf(iso) {
  const t = tashkentDay(iso);
  return t ? t.y + "-" + String(t.m).padStart(2, "0") + "-" + String(t.d).padStart(2, "0") : tkToday(0);
}
function btn(id, text, onclick, cls) { return el("button", { type: "button", class: "btn" + (cls ? " " + cls : ""), id, onclick }, text); }

/* ------------------------------------------------------------- the attempt */
// Point 1: the copy is kept and marked "sending" before anything is sent. null when the tab cannot keep it.
function freezeAttempt(sent) {
  const a = { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10), state: "sending", why: null, status: null,
    at: new Date().toISOString(), account: S.name || "", mode: S.mode, sale: JSON.parse(JSON.stringify(S.sale)), lastPct: S.lastPct,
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
  endAttempt();
  S.sale = Object.assign(newSale(), a.sale);
  S.lastPct = a.lastPct === undefined ? null : a.lastPct;
  S.refusal = { text: refusalText(e), sale: S.sale };
  if (S.locked) { keepSale(); return; }       // a 401: the page is locked; the sale comes back after sign-in, editable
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
  return e.message;
}
function refusalBox() {
  const r = S.refusal;
  if (!r || r.sale !== S.sale) return null;
  return el("div", { class: "outcome refused", id: "post-outcome", role: "alert" },
    el("span", { class: "lbl", text: tr("Not posted") }),
    el("p", { class: "oc-main", text: r.text }),
    r.stored === false ? null : el("p", { class: "small", text: tr("This attempt was not posted. The sale can be changed and posted again.") }));
}

/* ------------------------------------------------------- boot, history, ownership */
// After a sign-in or a reload: the attempt and the cases come back from the tab. One still "sending" lost its answer
// with the page: status unknown. The kept sale is not used while an attempt is open (the attempt is the sale).
function outcomeBoot(kept) {
  const cases = readJSON(CASES_KEY);
  S.cases = Array.isArray(cases) ? cases.filter(validAttempt) : [];
  const a = readJSON(ATTEMPT_KEY);
  if (!validAttempt(a)) return kept;
  if (a.state !== "unknown") { a.state = "unknown"; a.why = "reloaded"; storeJSON(ATTEMPT_KEY, a); }
  S.attempt = a;
  sstore(KEPT_KEY, null);
  S.sale = newSale(); S.lastPct = null;
  return 0;
}
// A page brought back from the browser's history keeps its memory: the tab's copy follows it, and one that was sending
// has lost its answer.
window.addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  pageLeaving = false;
  const a = S.attempt || readJSON(ATTEMPT_KEY);
  if (validAttempt(a)) {
    if (a.state === "sending" && !posting) { a.state = "unknown"; a.why = "reloaded"; }
    S.attempt = a; S.sale = newSale();
    storeJSON(ATTEMPT_KEY, a);
  }
  const stored = readJSON(CASES_KEY);
  if (Array.isArray(stored)) for (const c of stored.filter(validAttempt)) if (!S.cases.some((x) => x.id === c.id)) S.cases.push(c);
  if (!S.locked) renderAll();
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
      el("div", { class: "rv-main frozen", id: "frozen-sale" }, reviewMain(a.sale, mine || S.rights.crm)),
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
    el("span", { class: "lbl", text: tr("Status unknown") }),
    el("p", { class: "oc-main" }, el("b", { text: tr("Sale status unknown.") }), " ", tr("Do not post it again until Tickets has been checked.")),
    el("p", { class: "small oc-why", text: [whyText(a), tr("Sent by {name}, {when}.", { name: who(a.account) || "—", when: stamp(a.at) })].filter(Boolean).join(" ") }),
    draftLine(a),
    sameMode && live ? checkLine(a) : null);
  const acts = [];
  if (!sameMode) {
    box.append(el("p", { class: "oc-note", id: "oc-mode", text: tr("The till is now in {now}; this sale was sent in {then}. It can be checked only in {then}.",
      { now: modeName(S.mode), then: modeName(a.mode) }) }));
    if (S.rights.manage) acts.push(btn("oc-switch", tr("Switch back to {mode} to check", { mode: modeName(a.mode) }), () => switchMode(a.mode)));
  } else {
    const one = live && mine ? agreeing(a) : [];
    if (S.rights.view) acts.push(btn("oc-check", tr("Check Tickets"), () => checkTickets(a), one.length === 1 ? "" : "primary"));
    else box.append(el("p", { class: "oc-note", id: "oc-noview", text: tr("Your account cannot look up sales. Ask a manager to check Tickets.") }));
    if (one.length === 1) acts.push(btn("oc-match", tr("This is the sale: {no}", { no: one[0].no }), confirmMatch, "primary"));
    if (!live && S.rights.manage) acts.push(btn("oc-discard", tr("Discard this test sale"), discardTest));
  }
  if (S.rights.manage && (live || !sameMode)) acts.push(btn("oc-handoff", tr("Not found in Tickets"), handOff));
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
      btn("oc-retry", tr("Retry"), () => runCheck(subj)));
    return wrap;
  }
  const agree = c.results.filter((r) => r.agrees);
  wrap.append(el("p", { class: "small", text: tr("{n} read since {d}; {m} with the same total.", { n: pl(c.seen, "tkRead"), d: fmtDate(c.from + "T12:00:00+05:00"), m: c.results.length }) }));
  if (c.results.length) wrap.append(el("ul", { class: "oc-cands" }, c.results.map((r) => el("li", {},
    el("a", { href: "#/ticket/" + encodeURIComponent(r.ticket_id), text: r.no }), " ",
    el("span", { class: "tag " + (r.agrees ? "act" : "done"), text: tr(r.agrees ? "agrees" : "differs") })))));
  wrap.append(el("p", { class: "oc-verdict" + (agree.length === 1 && !c.note ? "" : " form-err"), id: "oc-verdict",
    text: agree.length === 0 ? tr("No ticket agrees with this sale.") : agree.length === 1 ? tr("One ticket agrees with this sale: {no}.", { no: agree[0].no })
      : tr("{n} tickets agree with this sale, so the till cannot tell which one it is.", { n: agree.length }) }));
  if (c.note) wrap.append(el("p", { class: "form-err", id: "oc-note", text: c.note }));
  return wrap;
}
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
// The list in the same mode, filters fresh: from the attempt's own Tashkent day through today, posted, from the till.
function checkTickets(subj) {
  S.checking = subj.id;
  S.tk = { f: { q: "", from: tkDayOf(subj.at), to: tkToday(0), seller: "", source: subj.mode === "training" ? "training" : "delardi", status: "posted" },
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
  const f = { from: tkDayOf(subj.at), to: tkToday(0), status: "posted", source: "delardi" };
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
      results.push({ ticket_id: x.ticket_id, no: shownNo(d.ticket), agrees: compareRows(subj, d).every((r) => r.same) });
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
  const row = (key, label, a, b, same) => rows.push({ key, label, sale: a, ticket: b, same: !!same });
  const src = subj.mode === "live" ? "delardi" : "training";
  row("source", tr("Source"), tr(SOURCE_LABEL[src]), tr(SOURCE_LABEL[t.source] || t.source || "—"), t.source === src);
  row("status", tr("Status"), tr("Posted"), tr(t.status === "void" ? "Void" : t.status === "posted" ? "Posted" : String(t.status || "—")), t.status === "posted");
  const ids = (xs) => xs.map((x) => x.piece_id).sort().join();
  row("pieces", tr("Pieces"), s.lines.map((l) => l.serial).sort().join(", "), lines.map((l) => l.serial_raw || "—").sort().join(", "),
    lines.length === s.lines.length && ids(lines) === ids(s.lines));
  const pct = (v) => Math.round((Number(v) || 0) * 10000);
  const lineText = (net, d, seller) => fmtUZS(net) + " · −" + (pctText(d) || "0") + "% · " + (seller || "—");
  for (const l of s.lines) {
    const m = lines.find((x) => x.piece_id === l.piece_id);
    const want = l.seller || s.seller, got = m ? m.seller || t.seller : null;
    row("line", l.serial, lineText(lineNet(l), l.discount_pct, want), m ? lineText(m.net, m.discount_pct, got) : "—",
      !!m && Number(m.net) === lineNet(l) && pct(m.discount_pct) === pct(l.discount_pct) && (got || "") === (want || ""));
  }
  row("seller", tr("Seller"), s.seller || "—", t.seller || "—", (t.seller || "") === (s.seller || ""));
  const total = docTotal(doc.lines);
  row("total", tr("Total"), fmtUZS(subj.total), fmtUZS(total), total === subj.total);
  const pk = (p) => (p.method || "") + "|" + (p.card_type || "") + "|" + Number(p.amount);
  const pt = (xs) => xs.map((p) => tr(METHOD_LABEL[p.method] || p.method || "") + (p.card_type ? " · " + (CARD_LABEL[p.card_type] || p.card_type) : "") + " " + fmtUZS(p.amount)).join(", ") || "—";
  row("payments", tr("Payments"), pt(s.payments), pt(pays), s.payments.map(pk).sort().join() === pays.map(pk).sort().join());
  row("operator", tr("Entered by"), who(subj.account) || "—", t.entered_by ? who(t.entered_by) : "—", sameName(t.entered_by, subj.account));
  const crm = !!S.rights.crm, name = doc.client_name || null;
  let want, same;
  if (s.walk_in) { want = walkInText(); same = !!t.walk_in && blank(t.client_id); }
  else if (s.client_id) { want = s.client_id + (crm && s.client_name ? " · " + s.client_name : ""); same = !t.walk_in && t.client_id === s.client_id; }
  else if (s.new_client) {
    want = tr("New client") + (crm ? ": " + s.new_client.name : "");
    same = !t.walk_in && !blank(t.client_id) && (!crm || !name || sameName(name, s.new_client.name));
  } else { want = "—"; same = false; }
  const got = t.walk_in ? walkInText() : t.client_id ? t.client_id + (crm && name ? " · " + name : "") : "—";
  row("client", tr("Client"), want, got, same);
  return rows;
}
// "Compare with this sale" on a ticket: the frozen sale beside it, every difference marked.
function compareTable(subj, doc) {
  const rows = compareRows(subj, doc), diffs = rows.filter((r) => !r.same).length;
  return el("div", { class: "oc-compare", id: "oc-compare" },
    el("p", { class: diffs ? "form-err" : "ok-line", id: "oc-compare-verdict",
      text: diffs ? tr("Differs from the sale in {n}.", { n: pl(diffs, "difference") }) : tr("Agrees with the sale in every point.") }),
    el("div", { class: "tk-scroll" }, el("table", { class: "tbl oc-cmp", "aria-label": tr("Compare with this sale") },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }), el("th", { scope: "col", text: tr("This sale") }), el("th", { scope: "col", text: tr("This ticket") }), el("th", { scope: "col" }))),
      el("tbody", {}, rows.map((r) => el("tr", { class: r.same ? "" : "diff", "data-key": r.key },
        el("th", { scope: "row", text: r.label }), el("td", { text: r.sale }), el("td", { text: r.ticket }),
        el("td", {}, r.same ? null : el("span", { class: "tag alert", text: tr("Differs") }))))))));
}
// The band over the Tickets list while one is being checked: the pieces and the total, the search's result, Back.
function checkBand() {
  const subj = checkingSubject();
  if (!subj) return el("div", { id: "check-band", hidden: true });
  return el("div", { class: "band oc-band", id: "check-band", role: "status" },
    el("span", { class: "lbl", text: tr("Checking") }),
    el("span", { class: "oc-what", text: tr("{pieces} · total {x} so'm", { pieces: piecesText(subj.sale), x: fmtUZS(subj.total) }) }),
    subj.mode === "live" ? checkLine(subj) : null,
    el("div", { class: "oc-acts" }, btn("oc-back", tr("Back to the sale"), () => go(subj === S.attempt ? "#/review" : "#/sale"))));
}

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
  let r;
  try { r = await api("drafts"); } catch (e) {
    if (e.status !== 401) setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: e.message }), true);
    return false;
  }
  if (!r || !Array.isArray(r.drafts) || r.mode !== subj.mode) {
    setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: tr("The answer could not be read.") }), true);
    return false;
  }
  S.drafts = r.drafts; refreshSuspended();
  const d = r.drafts.find((x) => x.draft_id === id);
  const ids = (xs) => (xs || []).map((x) => x.piece_id).sort().join();
  setDraftNote(subj, !d ? tr("Suspended sale #{n} is no longer on file. That does not prove this sale was posted.", { n: id })
    : ids(d.lines) !== ids(subj.sale.lines) || (d.seller || "") !== (subj.sale.seller || "")
      ? tr("Suspended sale #{n} is on file but differs from this sale. That does not prove anything about this sale.", { n: id })
      : tr("Suspended sale #{n} is still on file, as it was sent.", { n: id }), false);
  return true;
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
    : !compareRows(a, d).every((r) => r.same) ? tr("Ticket {no} no longer agrees with this sale.", { no: c.no }) : null;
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
  const yes = await kitConfirm({ title: tr("Not found in Tickets?"),
    body: tr("The sale moves to an open case with unknown status, kept in this tab, and the till is free for a new sale. The case is never posted again."),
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

/* ------------------------------------------------------------- open cases */
// On the till for anyone with Manage the till: "1 sale with unknown status", with Check Tickets again and Close the case.
function caseBand() {
  if (!S.rights.manage || !S.cases.length) return el("div", { id: "case-band", hidden: true });
  return el("section", { class: "band oc-band case-band", id: "case-band", role: "status" },
    el("span", { class: "lbl", text: pl(S.cases.length, "unknownSale") }),
    S.cases.map((c) => el("div", { class: "oc-case", "data-case": c.id },
      el("p", { class: "oc-what", text: tr("{pieces} · total {x} so'm", { pieces: piecesText(c.sale), x: fmtUZS(c.total) }) }),
      el("p", { class: "small", text: [tr("Sent by {name}, {when}.", { name: who(c.account) || "—", when: stamp(c.at) }),
        tr("Handed off by {name}, {when}.", { name: who(c.handed_by) || "—", when: stamp(c.handed_at) }), c.mode === "training" ? tr("Test sale.") : null].filter(Boolean).join(" ") }),
      c.draft_id ? el("p", { class: "small", text: S.draftNote && S.draftNote.id === c.id ? S.draftNote.text
        : tr("Suspended sale #{n} is kept with this sale; it is not re-created or cancelled.", { n: c.draft_id }) }) : null,
      c.mode === "live" && S.mode === "live" ? checkLine(c) : null,
      S.mode !== c.mode ? el("p", { class: "small", text: tr("Sent in {mode}: it can be checked only in that mode.", { mode: modeName(c.mode) }) }) : null,
      el("div", { class: "oc-acts" },
        S.rights.view && S.mode === c.mode ? btn("case-check", tr("Check Tickets again"), () => checkTickets(c)) : null,
        c.draft_id && S.mode !== c.mode ? null : btn("case-close", tr("Close the case"), () => closeCase(c))))));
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
