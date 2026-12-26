/* ===========================================================================
   The clients, as the Catalogue sees them (26 Dec 2026): "Find client" for a reservation (pieces.js).
   * The panel is the till's (ui/clients.js), and "+ New client" in it is the CRM's own form (crm/src/addclient.js); build.py
     puts both in here at their marks. The client's name, number and purchases come from crm-api, with the CRM session the home
     page's sign-in hands over. A person without the CRM's right is handed none: no search, no names, the reference is typed.
   * All of it is closed in one function: the two files were written for other pages, whose `call`, `S`, `el`, `RU` are not
     this one's. What comes out is crmClients. Nothing of a client is kept here once the panel is closed.
   * Client view, Lock and Back close it (floor.js closeAllLayers, app.js lockDown).
   ========================================================================= */
const crmClients = (function (PAGE, pageTr, say) {
  const RU = {
    "Client for this reservation": "Клиент для резерва",
    "No client": "Без клиента",
    "Searching…": "Ищем…",
    "{id} is deleted in the CRM. Choose another client.": "Запись {id} удалена в клиентской базе. Выберите другого клиента.",
    "so'm": "сум",
    "Saved: {id}.": "Сохранено: {id}.",
    "The CRM session has ended. Lock the Catalogue and sign in again to search clients.":
      "Сеанс клиентской базы закончился. Заблокируйте каталог и войдите снова, чтобы искать клиентов.",
    "Your account can view client records but not change them.": "Ваша учётная запись может просматривать данные клиентов, но не изменять их.",
    // what crm-api refuses a new client with
    "That is not a phone number.": "Это не номер телефона.",
    "Keep the note under 500 characters.": "Заметка — не длиннее 500 символов.",
    "That date of birth is outside the plausible range.": "Такая дата рождения невозможна.",
    "Choose a current sales rep or the shared list.": "Выберите действующего продавца или общий список.",
  };
  const PL = {}, MONTHS = KIT_MONTHS;
  const S = { crm: null, cp: null, ref: {}, get locked() { return PAGE.locked; }, get session() { return PAGE.session; } };
  let use = null, refBusy = false;            // what a chosen client is handed to, while the panel is open

  /* ------------------------------------------------------- the helpers those files write with */
  const tr = (s, vars) => (LANG === "ru" && Object.prototype.hasOwnProperty.call(RU, s) ? RU[s].replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m)) : pageTr(s, vars));
  const blank = (v) => v === null || v === undefined || String(v).trim() === "";
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") { if (v) n.className = v; }
      else if (k === "text") n.textContent = v;
      else if (k === "value") n.value = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (typeof x === "number" ? String(x) : x)));
    return n;
  }
  function pl(n, key) {
    const f = PL[key][LANG], a = Math.abs(n) % 10, b = Math.abs(n) % 100;
    return n + " " + (LANG !== "ru" ? f[n === 1 ? 0 : 1] : f[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2]);
  }
  const fmtUZS = (n) => (PAGE.hide ? "•••" : (Number(n) < 0 ? "\u2212" : "") + String(Math.abs(Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0"));
  const searchBox = (input) => el("span", { class: "q-box" }, svg(ICON.search), input);
  const touchDevice = () => window.matchMedia("(pointer: coarse)").matches;
  const toast = (msg, isErr) => say(msg, isErr), toastStay = (msg) => say(msg, true);
  // What stands inside host afresh; the control that had the focus gets it back, with its caret; when it is gone, box does.
  function drawInside(host, draw, box) {
    const at = document.activeElement, held = at && at !== host && host.contains(at);
    const sel = !held ? null : at.id ? "#" + CSS.escape(at.id) : at.dataset.id ? '[data-id="' + CSS.escape(at.dataset.id) + '"]' : null;
    const caret = held && at.tagName === "INPUT" ? at.selectionStart : null;
    draw();
    if (!held || host.contains(document.activeElement)) return;
    const n = (sel && host.querySelector(sel)) || box();
    if (n === box()) n.tabIndex = -1;
    n.focus({ preventScroll: true });
    if (typeof caret === "number" && n.setSelectionRange) { try { n.setSelectionRange(caret, caret); } catch (e) { /* not a text field */ } }
  }

  /* ------------------------------------------------- what addclient.js needs of its page */
  // crm-api with the CRM session. That session ended (or the right was taken away): the Catalogue stays as it is, and the
  // reference is typed.
  async function call(action, payload = {}) {
    const crm = S.crm;
    if (!crm) throw new Error(tr("This account does not have access to the CRM."));
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), apiLimit());
    let res, data = {};
    try {
      res = await fetch(CRM_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...payload, token: crm.token }), signal: ctl.signal });
      try { data = await res.json(); } catch (e) { if (ctl.signal.aborted) throw e; }
    } catch (e) {
      const slow = ctl.signal.aborted;
      throw Object.assign(new Error(pageTr(slow ? "The server did not answer. Try again." : "No connection. Check the Wi-Fi and try again.")), { status: 0, slow });
    } finally { clearTimeout(timer); }
    if (res.ok) return data;
    if ((res.status === 401 || (res.status === 403 && action !== "client_add")) && S.crm === crm) {
      crmDrop();
      toast(tr("The CRM session has ended. Lock the Catalogue and sign in again to search clients."), true);
      const ended = use;
      close();
      if (ended) ended.ended();
    }
    throw Object.assign(new Error(data.error ? tr(data.error) : pageTr("Request failed ({n})", { n: res.status })), { status: res.status, raw: data.error });
  }
  const canEdit = () => !!(S.crm && S.crm.can_edit);
  function pushOverlay() { /* the panel's one step in the history is the Catalogue's (floor.js) */ }
  function popOverlay(name, then) { if (then) then(); return false; }
  const typed = () => { const e = S.add; return !!e && !S.addBusy && [e.name, e.phone, e.dobText, e.gender, e.how, e.note].some((v) => !blank(v)); };
  function askThen(go) { if (typed()) kitUnsavedAsk(LANG).then((ok) => { if (ok && S.add) go(); }); else go(); }
  // "Open the card": here the client goes on the reservation. The form is closed by then; a client just saved comes this way too.
  async function openCard(id) {
    const to = use;
    if (!id || !to) return;
    closeClientPanel();
    to.use(id, null);
    let d;
    try { d = await call("client", { id }); } catch (e) { return; }      // the reference alone still says who it is
    if (/^(deleted|to_delete)$/.test((d.client || {}).record_state)) { if (to.gone(id)) toast(tr("{id} is deleted in the CRM. Choose another client.", { id }), true); }
    else to.use(id, cardName(d), true);
  }
  function refreshBehind() { /* nothing behind the form shows clients */ }

/*__ADD_CLIENT__*/
/*__FIND_CLIENT__*/

  // Who the person is as a sales rep, and the list of them: asked with the panel, and again until it is known. The form may
  // be open by then: its owner becomes the person, as if it had been known, unless somebody else was chosen.
  async function loadRef() {
    if (refBusy || !S.crm || S.crm.ref) return;
    const crm = S.crm;
    refBusy = true;
    try { await crmLoadRef(); } finally { refBusy = false; }
    if (S.crm !== crm) return loadRef();
    if (!crm.ref || !S.add || S.addBusy) return;
    if (S.add.owner === S.add.ownerWas && S.ref.my_rep) S.add.owner = S.add.ownerWas = S.ref.my_rep;
    renderAddClient();
  }

  const CLIENT_PANEL = {
    title: () => tr("Client for this reservation"),
    use: (id, name) => { const to = use; closeClientPanel(); if (to) to.use(id, name); },
    none: { id: "panel-no-client", text: () => tr("No client"), act: () => { if (use) use.use(null, null); } },
    link: () => null,                          // the form behind the panel is not saved yet: the client's page is a link once it is
    openTicket: () => null,
    addWords: () => { loadRef(); },
    addLeave: () => !typed() || kitUnsavedAsk(LANG),
  };
  function close() { closeAddClient(true); closeClientPanel(); use = null; }

  /* ------------------------------------------------------------- what the Catalogue uses */
  return {
    // may this person search clients: the CRM's right, and its session still good
    on: () => !!S.crm && new Date(S.crm.expires_at).getTime() > Date.now(),
    restore() { const s = crmStore(); S.crm = s && s.token ? Object.assign({ ref: null }, s) : null; },
    drop() { close(); crmDrop(); S.ref = {}; },
    // to: { use(id, name, later): the client chosen (null: none; later: the name of the one chosen, come after), gone(id): that one is a deleted record, true if it stood there, ended(): the CRM session is over }
    open(to) {
      use = to;
      loadRef();
      openClientPanel();
    },
    isOpen: () => !!(S.cp || S.add),
    typed,
    // the browser's Back: one thing at a time, the form with its question first
    back() { if (S.add) { if (!S.addBusy) closeAddAsk(); } else closeClientPanel(); },
    close,
  };
})(S, tr, (msg, isErr) => staffToast(msg, isErr));
