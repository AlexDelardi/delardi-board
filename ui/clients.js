/* ===========================================================================
   Find client: the panel that looks a client up in the CRM and hands them to what is being made: a sale at the till
   (registry/src/client.js), a reservation in the Catalogue (catalogue/src/crmclients.js). One panel, built into both.
   It says who the client is, who looks after them, what they bought here, the notes and the important dates; never the
   ABC class or the lifecycle tag. It reads through crm-api, with the CRM session the home page's sign-in hands over
   (kitHubAdopt in ui/hub.js puts it under CRM_KEY). A login without the CRM's right is handed none, and there is no panel.

   In the build it stands after crm/src/addclient.js, the CRM's form for a new client, built in unchanged. Here is what
   that form needs of the CRM's page and both tools give it alike: SHARED, isShared, who, radio, maskDmy, dmyToIso, and
   the form's place on the kit's controller. What it needs besides, the tool has: call, canEdit, pushOverlay, popOverlay,
   askThen, openCard, refreshBehind.

   The tool also has $, el, blank, tr, LANG, RU, S, fmtDate, fmtUZS, pl, PL, MONTHS, searchBox, drawInside, touchDevice, and
     CLIENT_PANEL = { title(): the panel's name, use(id, name): "Use this client", none: { id, text(), act() }: the button for
       nobody, link(id): the way to the client's page in the CRM, or null, openTicket(): what opens the ticket of a purchase
       by its line, or null, addWords?(box): the add form, just drawn, for words of the tool's own, addLeave?(): asked when Escape
       leaves the add form (false, or a Promise of it, keeps it open) }
   The styles: ui/clients.css.
   ========================================================================= */
const CRM_API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-api";
const CRM_KEY = "sales_crm_session";          // sessionStorage: gone when the tab closes; the key each tool gives kitHubAdopt
S.crm = null;                                 // { token, can_edit, name, expires_at, ref: {my_rep, sales_reps} } or null

Object.assign(RU, {
  "Find a client": "Найти клиента",
  "Name, phone or DLD-…": "Имя, телефон или DLD-…",
  "No client found for “{q}”.": "По запросу «{q}» клиентов нет.",
  "Loading the client…": "Загружаем клиента…",
  "Could not open this client: {e}": "Не удалось открыть клиента: {e}",
  "Owner": "Ответственный",
  "Last purchase {d}": "Последняя покупка {d}",
  "No purchases on file.": "Покупок нет.",
  "Purchases": "Покупки",
  "Opens the ticket": "Открывает чек",
  "Notes": "Заметки",
  "About the client": "О клиенте",
  "Important dates": "Важные даты",
  "Wedding anniversary": "Годовщина свадьбы",
  "Partner's birthday": "День рождения партнёра",
  "Child's birthday": "День рождения ребёнка",
  "Use this client": "Выбрать этого клиента",
  "+ New client": "+ Новый клиент",
  // what addclient.js says, as the CRM page translates it
  "Name": "Имя",
  "Female": "Женский",
  "Male": "Мужской",
  "Date of birth": "Дата рождения",
  "Owner": "Ответственный",
  "Note (optional)": "Заметка (необязательно)",
  "Saving…": "Сохраняем…",
  "Cancel": "Отмена",
  "Close": "Закрыть",
  "Unnamed record": "Без имени",
  "dd.mm.yyyy": "дд.мм.гггг",
  "Me ({name})": "Я ({name})",
  "Shared (store)": "Общий список (бутик)",
  "Telegram": "Telegram",
  "Other": "Другое",
  "Write the client's name.": "Напишите имя клиента.",
  "Enter the date as dd.mm.yyyy, for example 14.03.1988.": "Введите дату в формате дд.мм.гггг, например 14.03.1988.",
  "Enter the phone number, for example +998 90 123 45 67.": "Введите номер, например +998 90 123 45 67.",
  "Your account can view client records but not change them.": "Ваша учётная запись может просматривать данные клиентов, но не изменять их.",
  "This account does not have access to the CRM.": "У этой учётной записи нет доступа к клиентской базе.",
});
PL.purchase = { en: ["purchase", "purchases"], ru: ["покупка", "покупки", "покупок"] };
const CLIENT_DATE_KINDS = { anniversary: "Wedding anniversary", partner_birthday: "Partner's birthday", child_birthday: "Child's birthday", other: "Other" };

/* -------------------------------------------------------------- the session */
function crmStore(v) {
  try {
    if (v === undefined) return JSON.parse(sessionStorage.getItem(CRM_KEY) || "null");
    if (v === null) sessionStorage.removeItem(CRM_KEY);
    else sessionStorage.setItem(CRM_KEY, JSON.stringify({ token: v.token, can_edit: v.can_edit, name: v.name, expires_at: v.expires_at }));
  } catch (e) { /* storage blocked: the CRM session lives in memory only */ }
  return null;
}
// The owner choice of the add-client form reads S.ref.my_rep and S.ref.sales_reps.
async function crmLoadRef() {
  if (!S.crm) return;
  try {
    const r = await call("reference");
    if (S.crm) S.crm.ref = { my_rep: r.my_rep || null, sales_reps: r.sales_reps || [] };
    if (S.ref) Object.assign(S.ref, crmRefFields());
  } catch (e) { /* the form still offers the shared list */ }
}
const crmRefFields = () => (S.crm && S.crm.ref) ? { my_rep: S.crm.ref.my_rep, sales_reps: S.crm.ref.sales_reps } : { my_rep: null, sales_reps: [] };
function crmRestore() {
  const s = crmStore();
  if (s && s.token && new Date(s.expires_at).getTime() > Date.now()) { S.crm = Object.assign({ ref: null }, s); crmLoadRef(); }
  else S.crm = null;
}
function crmDrop() { S.crm = null; crmStore(null); }


/* ------------------------------------------------- what addclient.js needs */
const SHARED = "Shared (store)";
const isShared = (o) => o === SHARED || o === "Unassigned";
// Owners and reps: labels translate, names don't (as the CRM shows them).
function who(v) {
  if (blank(v)) return v;
  const m = /^Sales rep (\d+)$/.exec(String(v));
  if (m) return LANG === "ru" ? "Продавец " + m[1] : String(v);
  return tr(String(v));
}
function radio(name, value, checked, label, onpick, extra) {
  return el("label", { class: "opt" }, [
    el("input", { type: "radio", name, value, checked: checked ? true : null, onchange: () => onpick(value) }),
    el("span", {}, [label, extra || null]),
  ]);
}
// dd.mm.yyyy on screen, ISO to the server (as in crm/src/app.js).
function maskDmy(v) {
  const d = String(v || "").replace(/\D/g, "").slice(0, 8);
  return d.slice(0, 2) + (d.length > 2 ? "." + d.slice(2, 4) : "") + (d.length > 4 ? "." + d.slice(4) : "");
}
function dmyToIso(t) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(t || ""));
  if (!m) return null;
  const [dd, mm, yy] = [+m[1], +m[2], +m[3]];
  const x = new Date(Date.UTC(yy, mm - 1, dd));
  if (x.getUTCFullYear() !== yy || x.getUTCMonth() !== mm - 1 || x.getUTCDate() !== dd) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}
// The name the CRM shows for a record.
function cardName(card) {
  const c = (card && card.client) || {}, q = (card && card.queue) || {};
  return q.display_name || c.name_confirmed || c.name_colibri || c.name_marketing || null;
}

/* ------------------------------------------------------------- the panel */
// It stands on the kit's controller (ui/layer.js), as the sheets of modal() do: cpLayer while it is open. Every way out
// goes through closeClientPanel(); Escape and Lock close the layer, which clears S.cp and the search timer the same way.
let cpTimer = null, cpLayer = null;
function openClientPanel() {
  if (!S.crm) return;
  S.cp = { q: "", rows: null, busy: false, seq: 0, id: null, card: null, err: null, loading: false };
  renderClientPanel();
  const q = $("#client-q");
  if (q && !touchDevice()) q.focus();
}
function closeClientPanel() {
  clearTimeout(cpTimer);
  S.cp = null;
  const l = cpLayer;
  cpLayer = null;
  if (l) l.close();
}
async function cpSearch(q) {
  const cp = S.cp;
  if (!cp || S.locked) return;
  const seq = ++cp.seq;
  cp.busy = true;
  try {
    const r = await call("clients", { q, limit: 8 });
    if (!S.cp || seq !== S.cp.seq) return;
    cp.rows = r.rows || []; cp.err = null;
  } catch (e) {
    if (!S.cp || seq !== S.cp.seq) return;
    cp.rows = null; cp.err = e.message;
  }
  cp.busy = false;
  renderClientPanel();
}
async function cpOpen(id) {
  const cp = S.cp;
  if (!cp || S.locked) return;
  cp.id = id; cp.card = null; cp.loading = true; cp.err = null;
  renderClientPanel();
  try {
    const card = await call("client", { id });
    if (!S.cp || S.cp.id !== id) return;
    cp.card = card;
  } catch (e) {
    if (!S.cp || S.cp.id !== id) return;
    cp.err = tr("Could not open this client: {e}", { e: e.message });
  }
  cp.loading = false;
  renderClientPanel();
}
function clientCard(card) {
  const c = card.client || {}, roll = card.rollup || { lines: 0, net: 0 };
  const id = c.client_id, name = cardName(card) || tr("Unnamed record");
  const tx = card.transactions || [];
  const last = c.last_purchase_at || (tx[0] && tx[0].sold_at) || null;
  const purchase = (t) => {
    const kids = [
      el("span", { class: "pu-date", text: fmtDate(t.sold_at) }),
      el("span", { class: "pu-item" }, [t.brand, (LANG === "ru" ? t.cat_name_ru : t.cat_name_en) || t.item].filter(Boolean).join(" · ")),
      el("span", { class: "pu-net money", text: fmtUZS(t.net_uzs) }),
    ];
    return t.ticket_line_id && CLIENT_PANEL.openTicket()
      ? el("button", { type: "button", class: "purchase link", title: tr("Opens the ticket"), onclick: () => CLIENT_PANEL.openTicket()(t.ticket_line_id) }, kids)
      : el("div", { class: "purchase" }, kids);
  };
  const notes = (card.events || []).filter((e) => e.action === "note" && !blank(e.note));
  const about = card.personal && !blank(card.personal.about) ? card.personal.about : null;
  const dates = card.important_dates || [];
  return el("div", { class: "client-card", id: "client-card" },
    el("div", { class: "cc-head" },
      el("h4", { class: "cc-name" }, name, el("span", { class: "sr-only", text: " · " }), el("span", { class: "cid", text: id })),
      CLIENT_PANEL.link(id)),
    el("div", { class: "cc-owner" }, el("span", { class: "k", text: tr("Owner") + ": " }), el("b", { text: blank(c.client_owner) ? "—" : who(c.client_owner) })),
    el("div", { class: "cc-facts" },
      el("span", {}, pl(roll.lines || 0, "purchase")),
      el("span", { class: "money" }, fmtUZS(roll.net || 0) + " " + tr("so'm")),
      last ? el("span", { text: tr("Last purchase {d}", { d: fmtDate(last) }) }) : null),
    el("div", { class: "cc-sec" }, el("h5", { class: "lbl", text: tr("Purchases") }),
      tx.length ? el("div", { class: "purchases" }, tx.map(purchase)) : el("p", { class: "small", text: tr("No purchases on file.") })),
    notes.length || about ? el("div", { class: "cc-sec" }, el("h5", { class: "lbl", text: tr("Notes") }),
      about ? el("p", { class: "cc-note" }, el("b", { text: tr("About the client") + ". " }), about) : null,
      notes.map((e) => el("p", { class: "cc-note" }, el("span", { class: "when", text: fmtDate(e.at) + " · " + who(e.actor) + " — " }), e.note))) : null,
    dates.length ? el("div", { class: "cc-sec" }, el("h5", { class: "lbl", text: tr("Important dates") }),
      el("ul", { class: "cc-dates" }, dates.map((d) => {
        const k = tr(CLIENT_DATE_KINDS[d.kind] || d.kind);
        const what = d.kind === "other" ? (d.label || k) : k + (blank(d.label) ? "" : " (" + d.label + ")");
        const when = d.day + " " + MONTHS[LANG === "ru" ? "ru" : "en"][d.month - 1] + (d.year ? " " + d.year : "");
        return el("li", {}, el("span", { text: what }), el("span", { class: "money", text: when }));
      }))) : null);
}

function renderClientPanel() {
  const cp = S.cp;
  if (!cp || S.locked) return;
  const q = el("input", { type: "search", id: "client-q", autocomplete: "off", spellcheck: "false", value: cp.q,
    placeholder: tr("Name, phone or DLD-…"), "aria-label": tr("Find a client"),
    oninput: (ev) => {
      cp.q = ev.target.value;
      clearTimeout(cpTimer);
      const t = cp.q.trim();
      if (t.length < 2) { cp.seq++; cp.rows = null; cp.busy = false; renderClientPanel(); return; }
      cpTimer = setTimeout(() => cpSearch(t), 300);
    } });
  let results = null;
  if (cp.rows) {
    results = cp.rows.length
      ? cp.rows.map((r) => el("button", { type: "button", class: "cl-row" + (r.client_id === cp.id ? " on" : ""), "data-id": r.client_id, onclick: () => cpOpen(r.client_id) },
          el("span", { class: "cl-name", text: blank(r.display_name) ? tr("Unnamed record") : r.display_name }),
          el("span", { class: "cl-meta" }, [r.client_id, blank(r.client_owner) ? null : who(r.client_owner),
            r.last_purchase_at ? tr("Last purchase {d}", { d: fmtDate(r.last_purchase_at) }) : null].filter(Boolean).join(" · "))))
      : el("p", { class: "small", text: tr("No client found for “{q}”.", { q: cp.q.trim() }) });
  } else if (cp.busy) results = el("p", { class: "small", text: tr("Searching…") });
  const body = [];
  if (cp.err) body.push(el("p", { class: "form-err", role: "alert", text: cp.err }));
  if (cp.loading) body.push(el("p", { class: "small", text: tr("Loading the client…") }));
  if (cp.card) body.push(clientCard(cp.card));
  const box = el("section", { class: "panel cpbox", role: "dialog", "aria-modal": "true", "aria-labelledby": "cp-title" },
    el("div", { class: "cp-head" },
      el("h3", { id: "cp-title", text: CLIENT_PANEL.title() }),
      el("button", { class: "btn subtle close", type: "button", id: "client-close", "aria-label": tr("Close"), onclick: closeClientPanel, text: "×" })),
    el("div", { class: "cp-body" },
      el("div", { class: "cp-search" }, searchBox(q)),
      results ? el("div", { id: "client-results", class: "cl-list" }, results) : el("div", { id: "client-results", class: "cl-list" }),
      body),
    el("div", { class: "cp-foot" },
      canAdd() ? el("button", { type: "button", class: "btn", id: "new-client", onclick: openAddClient }, tr("+ New client")) : null,
      el("button", { type: "button", class: "btn subtle", id: CLIENT_PANEL.none.id, onclick: () => { closeClientPanel(); CLIENT_PANEL.none.act(); } }, CLIENT_PANEL.none.text()),
      cp.card ? el("button", { type: "button", class: "btn primary cp-use", id: "use-client",
        onclick: () => CLIENT_PANEL.use(cp.card.client.client_id, cardName(cp.card)) }, tr("Use this client")) : null));
  const kids = [el("div", { class: "panel-scrim", onclick: closeClientPanel }), box];
  let host = $("#client-panel");
  if (host) { drawInside(host, () => host.replaceChildren(...kids), () => box); return; }
  host = el("div", { id: "client-panel", class: "panel-wrap" }, kids);
  document.body.appendChild(host);
  // the focus goes to the panel itself, not to its first button; openClientPanel gives it to the search, except on a touch
  // screen, where that would open the keyboard
  box.tabIndex = -1;
  cpLayer = kitLayer(host, { focus: box, onClose: () => { cpLayer = null; closeClientPanel(); } });
}

/* ------------------------------------------------------- the CRM's add form */
const crmRenderAddClient = renderAddClient, crmCloseAddClient = closeAddClient;
// The form on the kit's controller: what it draws afresh inside #addwrap stays one layer, and the control that had the focus
// gets it back. Every close goes through closeAddClient; Lock and a tap of Escape that reaches the kit close the layer.
let addLayer = null;
closeAddClient = function (fromHistory, then) {
  const l = addLayer;
  addLayer = null;
  if (l) l.close();
  crmCloseAddClient(fromHistory, then);
};
renderAddClient = function () {
  if (!S.add) return;
  const was = $("#addwrap");
  if (was) drawInside(was, crmRenderAddClient, () => was.querySelector(".addbox")); else crmRenderAddClient();
  const box = $("#addwrap");
  if (!box) return;
  if (!was) addLayer = kitLayer(box, { focus: "#add-name", canClose: () => !S.addBusy && (!CLIENT_PANEL.addLeave || CLIENT_PANEL.addLeave()), onClose: () => { addLayer = null; crmCloseAddClient(true); } });
  if (CLIENT_PANEL.addWords) CLIENT_PANEL.addWords(box);
};
