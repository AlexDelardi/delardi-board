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
// noLabel: the frame round it is already headed "Client" (the sale). Without a client: Find client and Walk-in. With one:
// who it is, and under it the ways to change that; Walk-in stays one of them.
function renderClientSlot(container, noLabel) {
  const s = S.sale, nc = s.new_client, chosen = !!(s.client_id || nc);
  const heldNew = !s.walk_in && !chosen ? s.held_new : null;
  const btn = "btn" + (chosen ? " quiet" : "");
  const chip = (name, more, cls, title) => el("div", { class: "client-chip" + (cls || ""), id: "client-chip", title },
    el("span", { class: "client-ic", "aria-hidden": "true", html: '<svg viewBox="0 0 20 20" width="28" height="28"><circle cx="10" cy="6.5" r="3.5"/><path d="M3 18c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>' }),
    el("div", { class: "client-who" }, el("span", { class: "item", text: name }),
      more ? [el("span", { class: "sr-only", text: " · " }), el("span", { class: "cid", text: more })] : null,
      // wave 4.2b: the new client typed at the till is held until the sale is posted
      nc ? el("span", { class: "hint new-client-hint", id: "new-client-hint", text: tr("Saved in the CRM when the sale is posted.") }) : null));
  container.append(el("div", { class: "client-slot" },
    noLabel ? null : el("span", { class: "lbl", text: tr("Client") }),
    s.client_id ? chip(s.client_name || s.client_id, s.client_name ? s.client_id : null) : nc ? chip(nc.name, tr("new"), " new-client") : null,
    el("div", { class: "client-acts" },
      nc && canAdd() ? el("button", { class: btn, type: "button", id: "edit-new-client", "aria-label": tr("Edit the new client"), onclick: editNewClient }, tr("Edit")) : null,
      S.crm ? el("button", { class: btn, type: "button", id: "find-client", onclick: openClientPanel }, tr(chosen ? "Change client" : "Find client"))
        : el("span", { class: "no-crm", text: tr("No CRM access — Walk-in only") }),
      el("button", { class: btn, type: "button", id: "walk-in", "aria-pressed": s.walk_in ? "true" : "false", onclick: () => setWalkIn(!s.walk_in) }, walkInText())),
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
