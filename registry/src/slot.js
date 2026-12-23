/* ===========================================================================
   The client on the sale: what the sale and the payment show of the client, Walk-in, and the way to the client panel
   (client.js). saleClientText is also the review's and the comparison's.
   ========================================================================= */
Object.assign(RU, {
  "Find client": "Найти клиента",
  "Change client": "Сменить клиента",
  "Client on this sale: {n}": "Клиент продажи: {n}",
  "New client": "Новый клиент",
  "new": "новый",
  "Saved in the CRM when the sale is posted.": "Сохранится в клиентской базе, когда продажа будет проведена.",
  "Edit": "Изменить",
  "Edit the new client": "Изменить нового клиента",
  "New client held: {n}. Saved when the sale is posted by someone who can add clients.":
    "В продаже новый клиент: {n}. Он сохранится, когда продажу проведёт сотрудник, который может добавлять клиентов.",
  "New client held: saved when the sale is posted by someone who can add clients.":
    "В продаже новый клиент. Он сохранится, когда продажу проведёт сотрудник, который может добавлять клиентов.",
});
// addclient.js gives RU "Walk-in" its own CRM meaning ("how we met"), so the
// till's Walk-in button keeps its own wording here.
const walkInText = () => (LANG === "ru" ? "Без карты клиента" : "Walk-in");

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
