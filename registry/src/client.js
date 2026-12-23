/* ===========================================================================
   The client on a sale (spec §5.2) — read from the CRM through crm-api
   The till never shows a client's ABC class or lifecycle tag: the panel holds
   what a seller needs at the counter — who the client is, who looks after
   them in the CRM, what they bought here, notes and important dates.
   Without CRM access (no CRM rights for this passcode) only Walk-in is offered.
   "View in CRM ↗" opens ../crm/#<id>: the form the CRM page reads to open a
   card (crm/src/floor.js), relative so it works under the site's sub-path.
   Wave 4.2b: in the same tab, with the CRM page's Back (ui/back.js); the sale on
   screen is set aside in this tab for the trip (keepSale) and comes back on return.
   Wave 4.2b: "+ New client" no longer saves anything. The CRM's form
   (crm/src/addclient.js, built in unchanged) is filled as in the CRM, and the till
   holds what was typed with the sale (S.sale.new_client; with a suspended sale
   too). The CRM record is made only when the sale is posted, by the database,
   with the CRM's own checks. The till replaces the form's submit (addSubmit) for
   that, so the page never calls the CRM's client_add during a sale.
   ========================================================================= */
Object.assign(RU, {
  "Find client": "Найти клиента",
  "Change client": "Сменить клиента",
  "Find a client": "Найти клиента",
  "Client for this sale": "Клиент для продажи",
  "Name, phone or DLD-…": "Имя, телефон или DLD-…",
  "Type at least two characters.": "Введите хотя бы два символа.",
  "No client found for “{q}”.": "По запросу «{q}» клиентов нет.",
  "Loading the client…": "Загружаем клиента…",
  "Could not open this client: {e}": "Не удалось открыть клиента: {e}",
  "Owner": "Ответственный",
  "View in CRM ↗": "Открыть в базе ↗",
  "Opens the client's card in the Client Instrument": "Открывает карточку клиента в клиентской базе",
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
  "Client on this sale: {n}": "Клиент продажи: {n}",
  "The ticket for this purchase is not in the till.": "Чека этой покупки в кассе нет.",
  // wave 4.2b: the new client held with the sale
  "New client": "Новый клиент",
  "new": "новый",
  "Saved in the CRM when the sale is posted.": "Сохранится в клиентской базе, когда продажа будет проведена.",
  "Saved in the CRM only when the sale is posted. Nothing is saved before that.":
    "Клиент сохранится в клиентской базе только при проведении продажи. До этого ничего не сохраняется.",
  "Use for this sale": "Указать в продаже",
  "Edit": "Изменить",
  "Edit the new client": "Изменить нового клиента",
  "New client on this sale: {n}. Saved in the CRM when the sale is posted.":
    "Новый клиент в продаже: {n}. Сохранится в клиентской базе при проведении продажи.",
  "New client held: {n}. Saved when the sale is posted by someone who can add clients.":
    "В продаже новый клиент: {n}. Он сохранится, когда продажу проведёт сотрудник, который может добавлять клиентов.",
  "New client held: saved when the sale is posted by someone who can add clients.":
    "В продаже новый клиент. Он сохранится, когда продажу проведёт сотрудник, который может добавлять клиентов.",
  "Opens the client's card in the CRM, in this tab. The sale stays here; use Back to return.":
    "Открывает карточку клиента в базе в этой вкладке. Продажа сохранится; вернитесь кнопкой «Назад».",
});
PL.purchase = { en: ["purchase", "purchases"], ru: ["покупка", "покупки", "покупок"] };
// addclient.js gives RU "Walk-in" its own CRM meaning ("how we met"), so the
// till's Walk-in button keeps its own wording here.
const walkInText = () => (LANG === "ru" ? "Без карты клиента" : "Walk-in");
const CLIENT_DATE_KINDS = { anniversary: "Wedding anniversary", partner_birthday: "Partner's birthday", child_birthday: "Child's birthday", other: "Other" };

/* -------------------------------------------------------- the slot on a sale */
// The client on the sale as words: a client on file, the held new client, Walk-in, or "—".
function saleClientText(s) {
  if (s.walk_in) return walkInText();
  if (s.client_id) return s.client_name ? s.client_name + " · " + s.client_id : s.client_id;
  if (s.new_client) return s.new_client.name + " · " + tr("New client");
  if (s.held_new) return (s.held_new.name ? s.held_new.name + " · " : "") + tr("New client");
  return "—";
}
function renderClientSlot(container) {
  const s = S.sale;
  const walk = el("button", { class: "btn", type: "button", id: "walk-in", "aria-pressed": s.walk_in ? "true" : "false",
    onclick: () => setWalkIn(!s.walk_in) }, walkInText());
  const nc = s.new_client;
  const heldNew = !s.walk_in && !s.client_id && !nc ? s.held_new : null;
  container.append(el("div", { class: "client-slot" },
    el("span", { class: "lbl", text: tr("Client") + ":" }),
    s.client_id ? el("span", { class: "client-chip", id: "client-chip" },
      el("b", { text: s.client_name || s.client_id }), s.client_name ? el("span", { class: "cid", text: " · " + s.client_id }) : null) : null,
    // wave 4.2b: the new client typed at the till, held until the sale is posted
    nc ? el("span", { class: "client-chip new-client", id: "client-chip", title: tr("Saved in the CRM when the sale is posted.") },
      el("b", { text: nc.name }), el("span", { class: "cid", text: " · " + tr("new") })) : null,
    nc && canAdd() ? el("button", { class: "btn", type: "button", id: "edit-new-client", "aria-label": tr("Edit the new client"), onclick: editNewClient }, tr("Edit")) : null,
    walk,
    S.crm ? el("button", { class: "btn", type: "button", id: "find-client", onclick: openClientPanel }, tr(s.client_id || nc ? "Change client" : "Find client"))
      : el("span", { class: "no-crm", text: tr("No CRM access — Walk-in only") }),
    nc ? el("span", { class: "hint new-client-hint", id: "new-client-hint", text: tr("Saved in the CRM when the sale is posted.") }) : null,
    // wave 4.2b: a resumed sale holding a new client this person cannot add; suspending again keeps it
    heldNew ? el("span", { class: "hint new-client-hint", id: "held-new-client", text: heldNewText(heldNew) }) : null));
}
// The line for a held new client the person on the till cannot add.
function heldNewText(h) {
  return h.name ? tr("New client held: {n}. Saved when the sale is posted by someone who can add clients.", { n: h.name })
    : tr("New client held: saved when the sale is posted by someone who can add clients.");
}
function setWalkIn(on) {
  const s = S.sale;
  s.walk_in = on;
  if (on) { s.client_id = null; s.client_name = null; s.new_client = null; s.held_new = null; }
  renderAll();
}
function useClient(id, name) {
  const s = S.sale;
  s.client_id = id; s.client_name = name || null; s.walk_in = false; s.new_client = null; s.held_new = null;
  closeClientPanel();
  renderAll();
  toast(tr("Client on this sale: {n}", { n: name || id }));
}

/* ------------------------------------------------------------- the panel */
let cpTimer = null;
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
  const h = $("#client-panel");
  if (h) h.remove();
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
async function openPurchaseTicket(line_id) {
  try {
    const r = await api("ticket_by_line", { line_id });
    closeClientPanel();
    go("#/ticket/" + encodeURIComponent(r.ticket_id));
  } catch (e) {
    if (e.status === 404) toast(tr("The ticket for this purchase is not in the till."));
    else if (e.status !== 401) toast(e.message);
  }
}
function clientCard(card) {
  const c = card.client || {}, roll = card.rollup || { lines: 0, net: 0 };
  const id = c.client_id, name = cardName(card) || tr("Unnamed record");
  const tx = card.transactions || [];
  const last = c.last_purchase_at || (tx[0] && tx[0].sold_at) || null;
  const canOpen = !!(S.rights.view || S.rights.post);   // wave 4.2b (backlog 17): the post right opens a ticket too
  const purchase = (t) => {
    const kids = [
      el("span", { class: "pu-date", text: fmtDate(t.sold_at) }),
      el("span", { class: "pu-item" }, [t.brand, (LANG === "ru" ? t.cat_name_ru : t.cat_name_en) || t.item].filter(Boolean).join(" · ")),
      el("span", { class: "pu-net money", text: fmtUZS(t.net_uzs) }),
    ];
    return t.ticket_line_id && canOpen
      ? el("button", { type: "button", class: "purchase link", title: tr("Opens the ticket"), onclick: () => openPurchaseTicket(t.ticket_line_id) }, kids)
      : el("div", { class: "purchase" }, kids);
  };
  const notes = (card.events || []).filter((e) => e.action === "note" && !blank(e.note));
  const about = card.personal && !blank(card.personal.about) ? card.personal.about : null;
  const dates = card.important_dates || [];
  return el("div", { class: "client-card", id: "client-card" },
    el("div", { class: "cc-head" },
      el("h3", { class: "cc-name" }, name, el("span", { class: "cid", text: " · " + id })),
      crmLink(id)),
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
// "View in CRM ↗": the client's card in the CRM, in this tab (wave 4.2b). The CRM page offers Back (ui/back.js); the
// sale on screen is set aside in this tab for the trip (keepSale, app.js) and is put back when the till opens again.
function crmLink(id) {
  const href = (typeof kitToolHref === "function" && kitToolHref("crm", "#" + encodeURIComponent(id))) || "../crm/#" + encodeURIComponent(id);
  return kitBackLink(el("a", { class: "cc-crm", href, title: tr("Opens the client's card in the CRM, in this tab. The sale stays here; use Back to return."),
    text: tr("View in CRM ↗") }), { from: TOOL_ID, thing: "sale", lang: () => LANG,
    before: () => { keepSale(); closeClientPanel(); return true; } });
}

/* ------------------------------------------------- the new client, held with the sale (wave 4.2b)
   addclient.js's form, as the CRM draws it; its submit is the till's: the form's checks as the CRM page makes them, then
   the typed details go on the sale. Nothing reaches the CRM until the sale is posted (pos_post_sale makes the record). */
function holdNewClient(force) {
  const e = S.add;
  if (!e || S.addBusy) return;
  if (blank(e.name) || e.name.trim().length < 3) { S.addErr = tr("Write the client's name."); renderAddClient(); return; }
  if (!blank(e.dobText) && !e.dob) { S.addErr = tr("Enter the date as dd.mm.yyyy, for example 14.03.1988."); renderAddClient(); return; }
  if (!blank(e.phone) && String(e.phone).replace(/\D/g, "").length < 7) {
    S.addErr = tr("Enter the phone number, for example +998 90 123 45 67."); renderAddClient(); return;
  }
  const nc = { name: e.name.trim(), phone: blank(e.phone) ? null : e.phone.trim(), gender: e.gender || null, dob: e.dob || null,
    dobText: e.dobText || "", owner: e.owner || null, how_met: e.how || null, note: blank(e.note) ? null : e.note.trim() };
  if (force === true || (S.sale.new_client && S.sale.new_client.force && S.sale.new_client.name === nc.name)) nc.force = true;
  const s = S.sale;
  s.new_client = nc; s.held_new = null; s.client_id = null; s.client_name = null; s.walk_in = false;
  closeAddClient(false, () => { closeClientPanel(); renderAll(); });
  toast(tr("New client on this sale: {n}. Saved in the CRM when the sale is posted.", { n: nc.name }));
}
// The form again, filled with what the sale holds.
function editNewClient() {
  const nc = S.sale.new_client;
  if (!nc || !canAdd()) return;
  openAddClient();
  if (!S.add) return;
  Object.assign(S.add, { name: nc.name || "", phone: nc.phone || "", gender: nc.gender || "", dobText: nc.dobText || "", dob: nc.dob || "",
    owner: nc.owner || S.add.owner, how: nc.how_met || "", note: nc.note || "" });
  renderAddClient();
}
// The till's submit for the CRM's form (crm/src/addclient.js calls addSubmit by name), and the form's words for the till:
// the button says the client goes on the sale, and the hint says when the record is saved.
addSubmit = holdNewClient;
const crmRenderAddClient = renderAddClient;
renderAddClient = function () {
  crmRenderAddClient();
  const box = $("#addwrap");
  if (!box) return;
  const go = box.querySelector("form button[type=submit]");
  if (go && !S.addBusy) go.textContent = tr("Use for this sale");
  for (const p of box.querySelectorAll("p.hint")) {
    if (p.textContent === tr("A new record is a prospect until a first purchase is recorded. You can fill in the rest on the client card.")) {
      p.textContent = tr("Saved in the CRM only when the sale is posted. Nothing is saved before that.");
      p.id = "add-when";
    }
  }
};

function renderClientPanel() {
  const cp = S.cp;
  if (!cp || S.locked) return;
  let host = $("#client-panel");
  const focused = $("#client-q") === document.activeElement;
  const pos = focused ? $("#client-q").selectionStart : null;
  if (!host) { host = el("div", { id: "client-panel", class: "panel-wrap" }); document.body.appendChild(host); }
  host.innerHTML = "";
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
      ? cp.rows.map((r) => el("button", { type: "button", class: "cl-row" + (r.client_id === cp.id ? " on" : ""), onclick: () => cpOpen(r.client_id) },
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
      el("span", { id: "cp-title", class: "lbl", text: tr("Client for this sale") }),
      el("button", { class: "btn subtle close", type: "button", id: "client-close", "aria-label": tr("Close"), onclick: closeClientPanel, text: "×" })),
    el("div", { class: "cp-body" },
      el("div", { class: "cp-search" }, q),
      results ? el("div", { id: "client-results", class: "cl-list" }, results) : el("div", { id: "client-results", class: "cl-list" }),
      body),
    el("div", { class: "cp-foot" },
      canAdd() ? el("button", { type: "button", class: "btn", id: "new-client", onclick: openAddClient }, tr("+ New client")) : null,
      el("button", { type: "button", class: "btn subtle", id: "panel-walk-in", onclick: () => { closeClientPanel(); setWalkIn(true); } }, walkInText()),
      cp.card ? el("button", { type: "button", class: "btn primary cp-use", id: "use-client",
        onclick: () => useClient(cp.card.client.client_id, cardName(cp.card)) }, tr("Use this client")) : null));
  host.append(el("div", { class: "panel-scrim", onclick: closeClientPanel }), box);
  if (focused) { const n = $("#client-q"); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } }
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && S.cp && !S.add && !document.querySelector(".kit-confirm") && !document.querySelector("#kit-menu")) { e.preventDefault(); closeClientPanel(); }
});
