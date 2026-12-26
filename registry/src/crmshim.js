/* ===========================================================================
   The CRM, as the till sees it (Task 8)
   The till reads clients through crm-api, the CRM's own edge function, with the
   CRM session the home page's sign-in hands over (kitHubAdopt in ui/hub.js puts
   it under CRM_KEY). A login without CRM rights is handed none, and the till
   then offers Walk-in only. There is no database key here either.

   The panel itself, the CRM session and the add form's place are ui/clients.js,
   shared with the Catalogue. Here is what is the till's own: how it calls the
   service, who may add a client, and what the CRM's add form
   (crm/src/addclient.js, built in unchanged) needs of the page it stands on:
     call, canEdit, pushOverlay, popOverlay, askThen, openCard, refreshBehind.
   ========================================================================= */
Object.assign(RU, {
  "No CRM access — Walk-in only": "Нет доступа к клиентской базе — только «Без карты клиента»",
  "The CRM session has ended. Lock the till and sign in again to search clients.":
    "Сеанс клиентской базы закончился. Заблокируйте кассу и войдите снова, чтобы искать клиентов.",
});

/* ------------------------------------------------- what addclient.js needs */
// crm-api with the CRM token. A dead CRM session leaves the till as it is,
// Walk-in only, and says so once.
async function call(action, payload = {}) {
  if (!S.crm) throw new Error(tr("No CRM access — Walk-in only"));
  // wave 4.2b: a new client is made only by posting the sale (pos_post_sale); the till never adds one through the CRM
  if (action === "client_add") throw new Error(tr("Saved in the CRM only when the sale is posted. Nothing is saved before that."));
  const body = Object.assign({ action }, payload, { token: S.crm.token });
  const { res, data } = await sendRequest(CRM_API, body, apiLimit());
  if (!res.ok) {
    if (res.status === 401) {
      crmDrop();
      toast(tr("The CRM session has ended. Lock the till and sign in again to search clients."), true);
      if (typeof closeClientPanel === "function") closeClientPanel();
      renderAll();
    }
    const err = new Error(data.error ? serverText(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    throw err;
  }
  return data;
}
// "+ New client" (addclient.js canAdd): the CRM's edit right, and sales-api's own word on it (rights.crm_edit, wave 4.2b).
// A sales-api from before 4.2b does not say crm_edit and would drop the held client: then the form is not offered.
function canEdit() { return !!(S.crm && S.crm.can_edit && S.rights && S.rights.crm_edit === true); }
// The till routes by hash, so an overlay takes no history step here: the
// form simply opens and closes, and `then` runs at once.
function pushOverlay() { /* no history step on the till */ }
function popOverlay(name, then) { if (then) then(); return false; }
// The CRM asks "Leave without saving?" before the form closes with something filled in (crm/src/floor.js); the
// till's unsaved typing is its own (the total sheet), so here the form closes as it always has.
function askThen(go) { go(); }
// "Open the card": on the till that means the client goes on the sale.
// Called when the seller picks the record the form found already on file (the
// form no longer adds one here: client.js holds it with the sale, wave 4.2b).
// The form is already closed by then.
async function openCard(id) {
  if (!id) return;
  const s = S.sale;
  s.client_id = id; s.client_name = null; s.walk_in = false; s.new_client = null; s.held_new = null;
  if (typeof closeClientPanel === "function") closeClientPanel();
  renderAll();
  try {
    const card = await call("client", { id });
    if (S.sale.client_id === id) { S.sale.client_name = cardName(card); renderAll(); }
  } catch (e) { /* the reference alone still identifies the client */ }
}
function refreshBehind() { /* nothing behind the form needs reloading on the till */ }
