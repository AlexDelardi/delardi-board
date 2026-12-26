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
  "Client for this sale": "Клиент для продажи",
  "View in CRM ↗": "Открыть в базе ↗",
  "Opens the client's card in the CRM": "Открывает карточку клиента в клиентской базе",
  "The ticket for this purchase is not in the till.": "Чека этой покупки в кассе нет.",
  // wave 4.2b: the new client held with the sale
  "Saved in the CRM only when the sale is posted. Nothing is saved before that.":
    "Клиент сохранится в клиентской базе только при проведении продажи. До этого ничего не сохраняется.",
  "Use for this sale": "Указать в продаже",
  "New client on this sale: {n}. Saved in the CRM when the sale is posted.":
    "Новый клиент в продаже: {n}. Сохранится в клиентской базе при проведении продажи.",
  "Opens the client's card in the CRM, in this tab. The sale stays here; use Back to return.":
    "Открывает карточку клиента в базе в этой вкладке. Продажа сохранится; вернитесь кнопкой «Назад».",
});

async function openPurchaseTicket(line_id) {
  try {
    const r = await api("ticket_by_line", { line_id });
    closeClientPanel();
    go("#/ticket/" + encodeURIComponent(r.ticket_id));
  } catch (e) {
    if (e.status === 404) toast(tr("The ticket for this purchase is not in the till."), true);
    else if (e.status !== 401) toast(e.message, true);
  }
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
  const bad = addCheck();
  if (Object.keys(bad).length) { addShowBad(bad); return; }
  const nc = { name: e.name.trim(), phone: blank(e.phone) ? null : e.phone.trim(), gender: e.gender || null, dob: e.dob || null,
    dobText: e.dobText || "", owner: e.owner || null, how_met: e.how || null, note: blank(e.note) ? null : e.note.trim() };
  if (force === true || (S.sale.new_client && S.sale.new_client.force && S.sale.new_client.name === nc.name)) nc.force = true;
  const s = S.sale;
  if (S.refusal && S.refusal.sale === s) S.refusal.clientTyped = true;       // what the server refused was the form before this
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
  // the last post was refused for something in this form: it stands at its field
  const last = S.refusal && S.refusal.sale === S.sale && !S.refusal.clientTyped ? addServerBad(S.refusal.text) : null;
  if (last) addShowBad(last); else renderAddClient();
}
// The till's submit for the CRM's form (crm/src/addclient.js calls addSubmit by name), and the form's words for the till:
// the button says the client goes on the sale, and the hint says when the record is saved.
addSubmit = holdNewClient;

/* ------------------------------------------------------ the panel, on a sale */
const CLIENT_PANEL = {
  title: () => tr("Client for this sale"),
  use: useClient,
  none: { id: "panel-walk-in", text: walkInText, act: () => setWalkIn(true) },
  link: crmLink,
  openTicket: () => (S.rights.view || S.rights.post ? openPurchaseTicket : null),   // wave 4.2b (backlog 17): the post right opens a ticket too
  addWords(box) {
    const go = box.querySelector("form button[type=submit]");
    if (go && !S.addBusy) go.textContent = tr("Use for this sale");
    for (const p of box.querySelectorAll("p.hint")) {
      if (p.textContent === tr("A new record is a prospect until a first purchase is recorded. You can fill in the rest on the client card.")) {
        p.textContent = tr("Saved in the CRM only when the sale is posted. Nothing is saved before that.");
        p.id = "add-when";
      }
    }
  },
};
