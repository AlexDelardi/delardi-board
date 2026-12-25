/* Delardi Access — codes.js
   Passcodes: a code on screen, looking one up, issuing a new one. A code lives in the box that shows it and nowhere else. */
function codeBox(code, id) {
  const out = el("output", { class: "code", id, text: code });
  return el("div", { class: "code-row" }, out,
    el("button", { type: "button", class: "btn", id: id + "-copy", text: tr("Copy"), onclick: async () => {
      try { await navigator.clipboard.writeText(code); toast(tr("Copied.")); }
      catch (e) { const r = document.createRange(); r.selectNodeContents(out); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    } }));
}
/* A looked-up passcode stands in the card (#pass-shown) and nowhere else. codeOf: whose it is and from when, never the code itself;
   a card that is drawn again takes the box over as it is, unless another passcode has been issued meanwhile. */
let codeOf = null;
// it leaves the card at once, wherever this is called from
function codesAway() {
  const box = $("#pass-shown"), btn = $("#pass-show");
  codeOf = null;
  if (box) box.replaceChildren();
  if (btn) btn.textContent = tr("Show passcode");
}
const codeStamp = (p) => p.person_id + "|" + p.passcode_set_at;
function codeKept(P) {
  const box = $("#pass-shown");
  if (codeOf && P && P.person && box && box.firstChild && codeOf === codeStamp(P.person)) return box;
  codesAway();
  return null;
}
function codeBack(box) {
  const now = $("#pass-shown"), btn = $("#pass-show");
  if (!box) return;
  if (!now || !btn) { codeOf = null; return; }
  now.replaceWith(box); btn.textContent = tr("Hide");
}
// A passcode on screen: in a dialog of its own, built from the value and dropped with the dialog.
// own: the passcode is the reader's own, and issuing it ended their session. The page stays as it is while they read
// it and asks the server for nothing. The box has no ×; the scrim and Escape do nothing; focus starts on its one button
// and stays in the box. The button ("I have noted it. Back to sign-in") hands over to the home page's sign-in. The idle
// lock, a lock in another tab and the shared idle check (dropAll) still take the box away, and the code with it.
function showCode(title, code, own) {
  if (S.locked || locking) return;                 // Lock was pressed and waits for a save (saving.js): nothing comes on screen any more
  const note = own ? "This is your own passcode, and you are signed out now. Note it before you close this: you will need it to sign in again."
    : "Give it to them now. You can look it up again on their card.";
  const ok = el("button", { type: "button", class: "btn primary", id: "code-ok", onclick: () => { const h = $("#code-dialog"); if (h) h.remove(); }, text: tr(own ? "I have noted it. Back to sign-in" : "Close") });
  // whatever of the kit is open (Help, the menu, a question) goes: this box must be read and closed now. It goes before the
  // box is put in, so that the kit frees the page first and the page is shut again below, not freed under the box.
  if (own) kitMenuClose();
  const { host } = modal("code-dialog", title, [codeBox(code, "code-out"), el("p", { class: "small", id: "code-note", text: tr(note) })], [ok], "confirm", own);
  if (!own) return;
  host.dataset.own = "1";
  // everything else on the page is out of reach (as ui/dialog.js does): inert and hidden from screen readers; what was
  // already so is left as it was. #app is always taken, and given back only if no kit dialog is open and the page is not locked.
  const app = $("#app"), changed = [];
  for (const n of [...document.body.children]) {
    if (n === host || n === app || ["SCRIPT", "STYLE", "TEMPLATE"].includes(n.tagName) || n.inert) continue;
    changed.push([n, n.getAttribute("aria-hidden")]);
    n.inert = true; n.setAttribute("aria-hidden", "true");
  }
  app.inert = true; app.setAttribute("aria-hidden", "true");
  // Tab and Shift+Tab go round the box's own buttons; Escape is swallowed here, before the page's own Escape handlers
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return; }
    if (e.key !== "Tab") return;
    const f = [...host.querySelectorAll("button:not([disabled])")];
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  });
  const keepIn = (e) => { if (host.isConnected && !host.contains(e.target)) ok.focus(); };
  document.addEventListener("focusin", keepIn);
  ok.focus();
  ownTouched();
  const seen = new MutationObserver(() => {
    if (host.isConnected) return;
    seen.disconnect();
    document.removeEventListener("focusin", keepIn);
    for (const [n, was] of changed) { n.inert = false; if (was === null) n.removeAttribute("aria-hidden"); else n.setAttribute("aria-hidden", was); }
    if (!kitDlgOpen() && !S.locked) { app.inert = false; app.setAttribute("aria-hidden", "false"); }
    if (!S.locked) lockDown("passcode");
  });
  seen.observe(document.body, { childList: true });
}
// Whether one's own new passcode is on show (its session is over).
const ownCodeOpen = () => !!document.querySelector('#code-dialog[data-own="1"]');
// While it is: the shared "the server heard from this session" time is kept fresh, so no "still here" call goes out for a
// session that is over (its 401 would send the page to the sign-in and take the code away before it was noted).
function ownTouched() { if (ownCodeOpen() && typeof kitHubTouched === "function") kitHubTouched(); }
async function showPasscode() {
  const P = S.panel;
  if (!P || !P.person) return;
  const box = $("#pass-shown"), btn = $("#pass-show");
  if (box.firstChild) { codesAway(); return; }
  btn.disabled = true;
  try {
    const tok = S.token;
    const r = await api("show_passcode", { person_id: P.person.person_id });
    if (gone(tok) || S.panel !== P || !$("#pass-shown")) return;
    codesAway(); codeOf = codeStamp(P.person);
    $("#pass-shown").append(codeBox(r.passcode, "pass-out"));
    $("#pass-show").textContent = tr("Hide");
    load("snap", true);
  } catch (e) { toast(e.message, true); }
  const b = $("#pass-show"); if (b) b.disabled = false;
}
// New passcode is off from the press until the whole flow has ended (the question, the call), for that person on the
// whole page: closing the card and opening it again does not free it. An answer that is lost (no connection, no answer
// in time) or cannot be read is said, never asked again by itself: the change may have gone through. For one's own
// passcode a server error (5xx, or anything but a 4xx refusal) is taken the same way: the old one may no longer work.
function passBusy(id, mark) {
  if (mark) S.passBusyFor[id] = mark;
  else if (S.passBusyFor[id]) delete S.passBusyFor[id];
  const P = S.panel, b = P && P.person && P.person.person_id === id ? $("#pass-new") : null;
  if (b) b.disabled = !!mark;
}
async function newPasscode() {
  const P = S.panel;
  if (!P || !P.person || S.passBusyFor[P.person.person_id]) return;
  const p = P.person, own = isMe(p), id = p.person_id, mark = {};
  passBusy(id, mark);
  // freed on every way out, unless the page let go of it meanwhile (a lock) and a new press holds it now
  const free = () => { if (S.passBusyFor[id] === mark) passBusy(id, null); };
  try {
    const yes = await askOf(P, { title: tr("A new passcode for {name}?", { name: p.name }),
      body: tr(own ? "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box."
        : "The current passcode stops working at once and they are signed out everywhere."), ok: tr("Issue it"), lang: LANG });
    if (!yes || S.panel !== P) return;
    const tok = S.token;
    let r;
    try {
      r = await inTurn(() => (gone(tok) ? null : api("new_passcode", { person_id: id })));   // after a change that is on its way
    } catch (e) {
      if (gone(tok)) return;                       // locked, or signed in afresh: nothing is said to the session that follows
      free();
      if (e.status === 0 || (own && !(e.status >= 400 && e.status < 500))) return passUnsure(p, own, e.message);
      toast(e.message, true);
      return;
    }
    if (gone(tok)) return;                         // locked while the answer was on its way: the passcode is not shown
    free();
    changes++;
    if (!r || !r.person || typeof r.passcode !== "string" || !r.passcode) return passUnsure(p, own);
    putPerson(r.person);
    delete S.unseen[id];
    const Q = S.panel;                             // the card open now, if it is theirs (it may have been closed and opened again)
    if (Q && Q.person && Q.person.person_id === id) { Q.person = r.person; renderPanel(); }
    renderAll();
    showCode(tr("New passcode for {name}", { name: p.name }), r.passcode, own);
    if (!own) load("snap", true);                       // their own session ended with the old passcode: nothing more to ask
  } finally { free(); }
}
// The answer to a new passcode was lost or could not be read. One's own: a box that says so and stays until it is
// closed (the session may be over, so nothing is asked of the server). Someone else's: the error, and their card is read again.
function passUnsure(p, own, msg) {
  if (!own) {
    const may = tr("The change may have gone through. Look at their card before you issue another.");
    toast(msg ? msg + " " + may : may, true);      // a lost answer: the connection first, then what it means
    load("snap", true);
    return;
  }
  const ok = el("button", { type: "button", class: "btn primary", id: "pass-unknown-ok", onclick: () => { const h = $("#pass-unknown"); if (h) h.remove(); }, text: tr("Close") });
  modal("pass-unknown", tr("New passcode for {name}", { name: p.name }),
    [el("p", { id: "pass-unknown-note", role: "alert", text: tr("The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps.") })], [ok], "confirm");
  kitDlgAfter(() => { if (ok.isConnected) ok.focus(); });   // under an open dialog of the kit it takes the focus when that closes
}
