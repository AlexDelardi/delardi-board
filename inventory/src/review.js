/* ===========================================================================
   Stock — the review queue (spec 2026-11-16, Goal 4 / Screens → Review).
   Open items raised by the database (a piece missing from the export, a serial
   used twice, a sale that contradicts the stock, a late or dropped arrival).
   Anyone with the view right sees the list; with the manage right each row
   offers the answers its kind allows, then a note and Close the review, and `resolve`
   closes it. The tab label carries the open count (loadReviews on login and
   after every resolve). Every late answer checks S.locked and that S.rv is
   still the object it started with, as piece.js does.
   S.rv = { items | null, err, ans: { id, resolution, note, err, busy, confirming } | null, notes: { id: what was typed } }
   A note belongs to its question: an answer tapped in another row leaves it there, and it is back with that row's form.
   ========================================================================= */
Object.assign(RU, {
  "Kind": "Вид",
  "Raised": "Дата выявления",
  "Answer": "Ответ",
  "Still in stock": "Есть в наличии",
  "Still in transit": "Всё ещё в пути",
  "Not delivered": "Не поставлено",
  "Close this review?": "Закрыть проверку?",
  "Close the review": "Закрыть проверку",
  "Review closed.": "Проверка закрыта.",
  "No open reviews.": "Открытых проверок нет.",
  "Could not load the reviews.": "Не удалось загрузить проверки.",
  "Answer: {a}": "Ответ: {a}",
  "Things the stock check could not settle by itself.": "То, что сверка остатков не может решить сама.",
  "Things the stock check could not settle by itself. Choose an answer, add a note if needed, then close the review.":
    "То, что сверка остатков не может решить сама. Выберите ответ, при необходимости добавьте заметку и закройте проверку.",
});

// kind → the answers ops_resolve_review allows for it
const REVIEW_ANSWERS = {
  missing_from_export: ["sold", "damaged", "booked_out", "still_in_stock"],
  serial_reused: ["sold", "damaged", "booked_out", "still_in_stock"],
  ticket_conflict: ["sold", "damaged", "booked_out", "still_in_stock"],
  overdue_in_transit: ["still_in_transit", "not_delivered"],
  dropped_from_incoming: ["still_in_transit", "not_delivered"],
};
const ANSWER_WORD = { sold: "Sold", damaged: "Damaged", booked_out: "Marketing", still_in_stock: "Still in stock", still_in_transit: "Still in transit", not_delivered: "Not delivered" };
const kindWord = (k) => tr(REVIEW_KIND[k] || humanKey(k));          // REVIEW_KIND, humanKey: piece.js
const answerWord = (a) => tr(ANSWER_WORD[a] || humanKey(a));

// A piece that came without its serial carries a temporary number, T-000123 (piece.js serialShown). The service sends
// no flag for it with a review or a difference, so here it is known by its look.
const TEMP_NO = /^T-\d{6,}$/;
const serialSaid = (s) => (blank(s) ? "—" : serialShown({ serial: s, serial_pending: TEMP_NO.test(s) }));
const serialSpan = (s) => el("span", { class: "serial" }, TEMP_NO.test(s) ? [tr("No serial yet") + " · ", el("span", { class: "num", text: s })] : serialSaid(s));
// The piece in a row: its name in the serif over a small line with the serial; the whole of it opens the piece's page.
const pieceButton = (id, name, small) => el("button", { type: "button", class: "rv-piece", "data-piece": id, onclick: () => openPiece(id) },
  el("span", { class: "item", text: name }), " ", el("span", { class: "small" }, small));

let rvSeq = 0, rvDraws = 0;
function rvState() { return S.rv || (S.rv = { items: null, err: null, ans: null, notes: {} }); }
// the tab counts every question that waits: this queue's and "Same design?" (samedesign.js)
const countReviews = () => { S.reviewCount = ((S.rv && S.rv.items) || []).length + sameOpen().length; setReviewTab(); };
function setReviewTab() { setTabCount("review", "Review", S.reviewCount); }

// Ask for the open items: on login, when the tab opens (opened: a failure is then said, the questions of before stay), after a
// resolve or a refusal.
async function loadReviews(opened) {
  if (S.locked) return;
  const rv = rvState();
  const seq = ++rvSeq, held = !!rv.err && tryHeld($("#rv-host"));
  if (rv.err) { rv.err = null; drawReviews(); }                   // asked again after a failure: "Loading…"
  try {
    const items = await api("reviews");
    if (S.locked || S.rv !== rv || seq !== rvSeq) return;
    rv.items = items; rv.err = null;
    const a = rv.ans;
    if (a && !items.some((r) => r.review_id === a.id)) {          // closed elsewhere meanwhile
      rv.ans = null;
      if (a.err) toast(a.err, true);
    }
  } catch (e) {
    if (S.locked || S.rv !== rv || seq !== rvSeq) return;
    if (!rv.items) rv.err = e.message;
    else if (opened && $("#rv-host")) toast(tr("Could not load the reviews.") + " " + e.message, true);
  }
  countReviews();
  drawReviews();
  if (held) tryBack($("#rv-host"));
}

function renderReview(main) {
  main.append(el("section", { class: "screen", id: "screen-review" },
    el("div", { id: "rv-host" }), el("div", { id: "sd-host" })));
  drawReviews(); drawSame();
  loadReviews(true); loadSame(true);
}

function drawReviews() {
  const host = $("#rv-host");
  if (!host || S.locked) return;
  const rv = rvState();
  host.setAttribute("data-draws", ++rvDraws);                    // lets the tests wait for a redraw
  // The queue is asked for again when the tab opens and after every answer. When nothing on screen would change, it is left
  // alone: rebuilding it would take the note's field from under the fingers (on an iPad the keyboard closes).
  const a = rv.ans, now = JSON.stringify([rv.items, rv.err, sameOpen().length, a ? [a.id, a.resolution, a.err, a.busy] : null]);
  if (rv.items && host.rvDrawn === now) return;
  host.rvDrawn = now;
  const focus = focusMark(host);
  host.innerHTML = "";
  const n = (rv.items || []).length + sameOpen().length, manage = !!S.rights.manage;
  host.append(el("h1", { class: "title rv-title" }, tr("Review"), n ? [" ", el("span", { class: "n", text: String(n) })] : null));
  if (rv.err && !rv.items) {
    host.append(errorPanel(tr("Could not load the reviews."), rv.err, loadReviews));
    return;
  }
  if (!rv.items) { host.append(el("p", { class: "loading-line", text: tr("Loading…") })); return; }
  if (!rv.items.length && sameOpen().length) return;                // the questions under it are all there is
  if (!rv.items.length) { host.append(el("p", { class: "rv-empty", id: "rv-empty", text: tr("No open reviews.") })); return; }
  host.append(el("p", { class: "rv-lede", text: tr(manage ? "Things the stock check could not settle by itself. Choose an answer, add a note if needed, then close the review."
    : "Things the stock check could not settle by itself.") }));
  // one body per question, its answer form inside it: the open question is one tinted block, and no other row changes
  const bodies = rv.items.map((r) => {
    const open = manage && rv.ans && rv.ans.id === r.review_id;
    return el("tbody", { class: open ? "open" : null }, reviewRow(r, manage, rv), open ? answerForm(r, rv.ans) : null);
  });
  host.append(el("div", { class: "tbl-wrap rv-wrap", id: "rv-rows" }, el("table", { class: "tbl reviews", id: "rv-table" },
    el("thead", {}, el("tr", {},
      el("th", { scope: "col", text: tr("Kind") }), el("th", { scope: "col", text: tr("Piece") }),
      el("th", { scope: "col", text: tr("State") }), el("th", { scope: "col", text: tr("Raised") }),
      manage ? el("th", { scope: "col", text: tr("Answer") }) : null)),
    bodies)));
  restoreFocus(host, focus);
}

// A redraw (a reload of the queue, a refusal) rebuilds every node: whatever held keyboard focus
// inside the queue gets it back. Marked by row and answer, or by id (the form's own controls).
// Not on a touch device, and only while the queue is on screen (not on a piece's page).
const keepsFocus = () => !touchDevice() && !!$("#rv-host");
function focusMark(host) {
  if (!keepsFocus()) return null;
  const a = document.activeElement;
  if (!a || !host.contains(a)) return null;
  const row = a.closest("tr.rrow");
  const m = { id: a.id || null, review: row ? row.getAttribute("data-review") : null, answer: a.getAttribute("data-answer"), piece: a.classList.contains("rv-piece") };
  if (a.id === "rv-note") m.pos = a.selectionStart;
  return m;
}
function restoreFocus(host, m) {
  if (!m || !keepsFocus()) return;
  let n = null;
  if (m.id) n = $("#" + m.id, host);
  else if (m.review) {
    const row = host.querySelector('tr.rrow[data-review="' + m.review + '"]');
    n = row && (m.answer ? row.querySelector('button[data-answer="' + m.answer + '"]') : m.piece ? row.querySelector(".rv-piece") : null);
  }
  if (!n) return;
  n.focus();
  if (m.pos !== undefined) { try { n.setSelectionRange(m.pos, m.pos); } catch (e) { /* ignore */ } }
}

function reviewRow(r, manage, rv) {
  const p = r.piece || {};
  const a = rv.ans && rv.ans.id === r.review_id ? rv.ans : null;
  const name = [p.model_name, p.article, p.brand].find((x) => !blank(x)) || "—";
  return el("tr", { class: "rrow" + (a ? " open" : ""), "data-review": r.review_id },
    el("td", { class: "rk" }, el("span", { class: "rk-word", text: kindWord(r.kind) }),
      !blank(r.note) ? el("span", { class: "rv-note small", text: reviewNote(r.note) }) : null),
    el("td", { class: "rp" }, pieceButton(p.piece_id, name, [blank(p.brand) || p.brand === name ? null : p.brand + " · ", serialSpan(p.serial)])),
    el("td", { class: "st" }, stateTag(p.state)),
    el("td", { class: "since", "data-label": tr("Raised"), text: fmtDate(r.raised_at) }),
    manage ? el("td", { class: "ra", "data-label": tr("Answer") }, el("div", { class: "rv-answers", role: "group" }, (REVIEW_ANSWERS[r.kind] || []).map((x) =>
      el("button", { type: "button", class: "btn rv-ans", "data-answer": x, "aria-pressed": a && a.resolution === x ? "true" : "false",
        disabled: a && a.busy ? true : null, onclick: () => pickAnswer(r.review_id, x), text: answerWord(x) })))) : null);
}

function answerForm(r, a) {
  const keep = (ev) => { a.note = rvState().notes[a.id] = ev.target.value; };
  return el("tr", { class: "rv-formrow" }, el("td", { colspan: "5" },
    el("form", { class: "rv-form", id: "rv-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); confirmAnswer(); } },
      el("label", { class: "rv-field", for: "rv-note" },
        el("span", { class: "lbl", text: tr("Answer: {a}", { a: answerWord(a.resolution) }) + " · " + tr("Note") + " · " + tr("Optional") }),
        el("textarea", { id: "rv-note", maxlength: "500", rows: "2", value: a.note, oninput: keep })),
      el("p", { class: "form-err rv-err", role: "alert", hidden: a.err ? null : true, text: a.err || "" }),
      el("div", { class: "pc-form-foot" },
        el("button", { type: "submit", class: "btn primary", id: "rv-confirm", disabled: a.busy ? true : null, text: tr("Close the review") }),
        el("button", { type: "button", class: "btn", id: "rv-cancel", disabled: a.busy ? true : null,
          onclick: () => { const x = rvState().ans; rvState().ans = null; delete rvState().notes[x.id]; drawReviews(); focusAfter(x.id, x.resolution); }, text: tr("Cancel") })))));
}

// Keyboard focus after a form closes or a row goes: that row's answer button, else the next
// row's first one, else the tab (never body).
function focusAfter(id, resolution, removed) {
  if (touchDevice()) return;
  const rows = [...document.querySelectorAll("#rv-rows tr.rrow")];
  let target = null;
  if (!removed) {
    const r = rows.find((n) => n.getAttribute("data-review") === String(id));
    target = r && (r.querySelector('button[data-answer="' + resolution + '"]') || r.querySelector("button[data-answer]"));
  } else if (rows.length) {
    const next = removed.next !== null && rows.find((n) => n.getAttribute("data-review") === String(removed.next));
    const r = next || rows[rows.length - 1];
    target = r.querySelector("button[data-answer]") || r.querySelector(".rv-piece");
  }
  (target || $("#tab-review")).focus();
}
function pickAnswer(id, resolution) {
  const rv = rvState();
  if (rv.ans && (rv.ans.busy || rv.ans.confirming)) return;
  rv.ans = { id, resolution, note: rv.notes[id] || "", err: null, busy: false, confirming: false };
  drawReviews();
  const n = $("#rv-note");
  if (n && !touchDevice()) n.focus();
}

async function confirmAnswer() {
  const rv = S.rv;
  const a = rv && rv.ans;
  if (!a || a.busy || a.confirming || S.locked) return;
  const item = rv.items.find((r) => r.review_id === a.id);
  if (!item) return;
  const note = a.note.trim();
  const piece = item.piece || {};
  const body = [kindWord(item.kind) + " · " + serialSaid(piece.serial), tr("Answer: {a}", { a: answerWord(a.resolution) })];
  if (note) body.push(note);
  a.confirming = true;
  const ok = await kitConfirm({ title: tr("Close this review?"), body, ok: tr("Close the review"), cancel: tr("Cancel"), lang: LANG });
  a.confirming = false;
  if (!ok && !S.locked && S.rv === rv && rv.ans === a) { const n = $("#rv-note"); if (n && !touchDevice()) n.focus(); }   // back to the form
  if (!ok || S.locked || S.rv !== rv || rv.ans !== a) return;
  a.busy = true; a.err = null;
  drawReviews();
  const req = { review_id: a.id, resolution: a.resolution };
  if (note) req.note = note;
  try {
    await api("resolve", req);
    if (S.locked || S.rv !== rv) return;             // locked meanwhile: nothing is drawn
    const idx = rv.items.findIndex((r) => r.review_id === a.id);
    const nextItem = rv.items[idx + 1] || rv.items[idx - 1];
    rv.items = rv.items.filter((r) => r.review_id !== a.id);
    rv.ans = null; delete rv.notes[a.id];
    countReviews(); drawReviews();
    if ($("#rv-host")) focusAfter(a.id, a.resolution, { next: nextItem ? nextItem.review_id : null });
    toast(tr("Review closed."));
    loadReviews();
    if (typeof loadList === "function") loadList();                      // an answer such as Damaged moves a piece
    if (S.pc && S.pc.id === piece.piece_id && typeof loadPiece === "function") loadPiece(S.pc.id);
  } catch (e) {
    if (S.locked || S.rv !== rv) return;
    a.busy = false; a.err = e.message;
    if (e.status === 409) loadReviews();             // it may have been closed elsewhere
    drawReviews();
  }
}
